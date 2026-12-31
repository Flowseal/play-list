import io
import json
import unittest
import zipfile
from types import SimpleNamespace
from unittest.mock import patch

import httpx

from modules.search import modrinth, packs
from modules.search.models import SearchQuery
from modules.search.packs_common import _releases
from modules.search.packs_manifest import manifest


def condition(value, kind="mod", negated=False):
    return {"value": value, "label": value, "kind": kind, "negated": negated}


def group(*children, op="and", negated=False):
    return {"op": op, "children": children, "negated": negated}


def archive(name, files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr(name, json.dumps({"files": files}), compress_type=zipfile.ZIP_DEFLATED)
        z.writestr("modlist.html", '<a href="https://www.curseforge.com/minecraft/mc-mods/create">Create</a>')
        z.writestr("overrides/config/settings", b"." * 200000)
    return out.getvalue()


def partial(request, data):
    start, stop = map(int, request.headers["Range"].removeprefix("bytes=").split("-"))
    return httpx.Response(
        206,
        headers={"Content-Range": f"bytes {start}-{stop}/{len(data)}"},
        content=data[start : stop + 1],
    )


class PackSearchTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        _releases.clear()
        fake = SimpleNamespace(curseforge_api_key="test-key")
        settings = patch("modules.search.curseforge.settings", fake)
        settings.start()
        self.addCleanup(settings.stop)

    def client(self, mock):
        client = httpx.AsyncClient(transport=httpx.MockTransport(mock))
        self.addAsyncCleanup(client.aclose)
        return client

    def test_native_filters_respect_groups_and_local_negation(self):
        create = condition("mr:Create", negated=True)
        butchery = condition("mr:Butchery")
        blood_magic = condition("mr:BloodMagic")
        query = SearchQuery(catalog="modpack", expression=group(create, group(butchery, blood_magic, op="or")))
        mods = ["embedded_dependency_project_ids:BloodMagic", "embedded_dependency_project_ids:Butchery"]
        self.assertIn(mods, modrinth._facets(query))
        query = SearchQuery(catalog="modpack", expression=group(create, blood_magic, op="or"))
        self.assertEqual(modrinth._facets(query), [["project_type:modpack"]])
        query = SearchQuery(
            catalog="modpack",
            expression=group(
                group(condition("horror", "category"), condition("magic", "category")),
                condition("expert", "category"),
                op="or",
            ),
        )
        self.assertIn(["categories:expert", "categories:horror"], modrinth._facets(query))
        self.assertIn(["categories:expert", "categories:magic"], modrinth._facets(query))

    async def test_range_filters_keep_boundaries_inclusive_and_advance_past_empty_batches(self):
        def mock(req):
            if req.url.path.endswith("/search"):
                return httpx.Response(
                    200,
                    json={
                        "total_hits": 9,
                        "hits": [
                            {
                                "project_id": "IdX",
                                "title": "Title",
                                "author": "Alex",
                                "date_created": "2025-01-02T00:00:00Z",
                                "downloads": 17,
                                "latest_version": "x",
                            }
                        ],
                    },
                )
            return httpx.Response(200, json=[{"id": "x", "project_id": "IdX"}])

        client = self.client(mock)
        query = SearchQuery(
            catalog="modpack",
            author="alex",
            downloads_min=17,
            downloads_max=17,
            released_from="2025-01-02",
            released_to="2025-01-02",
        )
        page = await packs.search(client, query, "modrinth", 0, 1)
        self.assertEqual(len(page.items), 1)
        query.author = "Unknown"
        page = await packs.search(client, query, "modrinth", 1, 1)
        self.assertEqual((page.items, page.next_offset), ([], 2))

    async def test_curseforge_latest_compatible_file_and_bounded_reads(self):
        data = archive("manifest.json", [{"projectID": 42, "fileID": 54}])
        requests = []
        pack = {
            "id": 8,
            "name": "Pack",
            "slug": "a",
            "latestFiles": [
                {"id": 1, "gameVersions": ["1.21.1", "Forge"], "fileDate": "2025-01-03"},
                {"id": 2, "gameVersions": ["1.20", "Fabric"], "fileDate": "2025-01-02"},
            ],
            "latestFilesIndexes": [
                {"fileId": 3, "gameVersion": "1.21.1", "modLoader": 4},
                {"fileId": 4, "gameVersion": "1.21.1", "modLoader": 4},
            ],
        }

        def mock(req):
            if req.url.host == "api.curseforge.com":
                self.assertEqual(req.headers["x-api-key"], "test-key")
                if req.url.path == "/v1/mods/search":
                    self.assertEqual(req.url.params["sortField"], "1")
                    self.assertEqual(req.url.params["sortOrder"], "desc")
                    return httpx.Response(200, json={"data": [pack], "pagination": {"totalCount": 1}})
                self.assertEqual(req.url.path, "/v1/mods/files")
                self.assertEqual(json.loads(req.content)["fileIds"], [3, 4])
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {"id": 3, "gameVersions": ["1.21.1", "Fabric"], "fileDate": "2024-01-01"},
                            {
                                "id": 4,
                                "gameVersions": ["1.21.1", "Fabric"],
                                "fileDate": "2024-01-02",
                                "downloadUrl": "https://edge.forgecdn.net/pack.zip",
                                "fileLength": len(data),
                                "displayName": "4",
                            },
                        ]
                    },
                )
            self.assertNotIn("x-api-key", req.headers)
            if req.url.host == "edge.forgecdn.net":
                return httpx.Response(302, headers={"Location": "https://mediafilez.forgecdn.net/pack.zip"})
            response = partial(req, data)
            requests.append(len(response.content))
            return response

        query = SearchQuery(
            catalog="modpack",
            versions=["1.21.1"],
            loaders=["fabric"],
            mods_min=1,
            expression=group(condition("cf:42"), condition("cf:52", negated=True)),
        )
        batch = await packs.search(self.client(mock), query, "curseforge", 0, 1)
        self.assertEqual([(i.version, i.loader, i.mod_count) for i in batch.items], [("4", "Fabric", 1)])
        self.assertLess(sum(requests), len(data))
        self.assertIsNone(batch.next_offset)

    async def test_incomplete_files_do_not_prove_not_but_other_branches_still_match(self):
        def mock(req):
            self.assertEqual(req.url.path, "/v1/mods/search")
            rows = [{"slug": tag, "name": tag, "categories": [{"name": tag}]} for tag in ("Tech", "Magic")]
            return httpx.Response(200, json={"data": rows, "pagination": {"totalCount": 8}})

        query = SearchQuery(
            catalog="modpack",
            expression=group(
                condition("cf:1", negated=True),
                condition("magic", kind="category"),
                op="or",
            ),
        )
        batch = await packs.search(self.client(mock), query, "curseforge", 2, 2)
        self.assertEqual([i.name for i in batch.items], ["Magic"])
        self.assertTrue(batch.warnings)
        self.assertEqual(batch.next_offset, 4)

    async def test_modrinth_batches_releases_and_checks_one_version(self):
        calls = []

        def mock(req):
            calls.append(req.url.path)
            if req.url.path == "/v2/search":
                self.assertEqual(req.url.params["index"], "relevance")
                self.assertIn(["versions:1.20.1"], json.loads(req.url.params["facets"]))
                return httpx.Response(
                    200,
                    json={
                        "total_hits": 7,
                        "hits": [
                            {
                                "project_id": "IdA",
                                "title": "Project A",
                                "latest_version": "new",
                                "icon_url": "cover_96.webp",
                            },
                            {"project_id": "IdB", "title": "Project B", "latest_version": "other"},
                        ],
                    },
                )
            if req.url.path == "/v2/versions":
                self.assertEqual(json.loads(req.url.params["ids"]), ["new", "other"])
                return httpx.Response(
                    200,
                    json=[
                        {
                            "id": "other",
                            "project_id": "IdB",
                            "game_versions": ["1.20.1"],
                            "loaders": ["fabric"],
                            "dependencies": [
                                {"project_id": x, "dependency_type": "embedded"} for x in ("BB", "CC")
                            ],
                        },
                        {"id": "new", "project_id": "IdA", "game_versions": ["1.21.1"], "loaders": ["fabric"]},
                    ],
                )
            if req.url.path == "/v2/projects":
                self.assertEqual(json.loads(req.url.params["ids"]), ["IdA"])
                return httpx.Response(200, json=[{"id": "IdA", "raw_icon_url": "full.png"}])
            self.assertEqual(req.url.path, "/v2/project/IdA/version")
            return httpx.Response(
                200,
                json=[
                    {
                        "id": name,
                        "version_number": name,
                        "date_published": date,
                        "game_versions": ["1.20.1"],
                        "loaders": ["fabric"],
                        "dependencies": [{"project_id": mod, "dependency_type": "embedded"}],
                    }
                    for name, date, mod in [("older", "2024-01-01", "CC"), ("selected", "2025-01-01", "BB")]
                ],
            )

        query = SearchQuery(
            catalog="modpack",
            versions=["1.20.1"],
            loaders=["fabric"],
            expression=group(condition("mr:BB"), group(condition("mr:CC"), negated=True)),
        )
        batch = await packs.search(self.client(mock), query, "modrinth", 0, 2)
        self.assertEqual(
            [(i.url, i.version) for i in batch.items], [("https://modrinth.com/modpack/IdA", "selected")]
        )
        self.assertEqual(batch.next_offset, 2)
        self.assertEqual(batch.items[0].images, ["full.png"])
        self.assertEqual(calls, ["/v2/search", "/v2/versions", "/v2/project/IdA/version", "/v2/projects"])

    async def test_ftb_sorts_projects_by_plays_and_reuses_version_info(self):
        calls = []

        def mock(req):
            calls.append(req.url.path)
            if req.url.path.endswith("/all"):
                return httpx.Response(200, json={"packs": [1, 2]})
            if req.url.path.endswith("/mods"):
                return httpx.Response(200, json={"mods": [{"curseProject": 20}]})
            key = int(req.url.path.split("/")[-1])
            return httpx.Response(
                200,
                json={
                    "id": key,
                    "name": f"Project {key}",
                    "plays": key,
                    "installs": 30 - key,
                    "versions": [
                        {
                            "id": key * 10,
                            "targets": [
                                {"name": "minecraft", "version": "1.21.1"},
                                {"name": "neoforge", "type": "modloader"},
                            ],
                        }
                    ],
                },
            )

        query = SearchQuery(catalog="modpack", providers=["ftb"], expression=group(condition("cf:20,mr:abc")))
        client = self.client(mock)
        for _ in range(2):
            batch = await packs.search(client, query, "ftb", 0, 1)
            self.assertEqual([i.url for i in batch.items], ["https://www.feed-the-beast.com/modpacks/2"])
            self.assertEqual(batch.next_offset, 1)
        self.assertEqual(len(calls), 4)
        self.assertTrue(calls[-1].endswith("/2/20/mods"))
        query.sort = "downloads"
        self.assertEqual((await packs.search(client, query, "ftb", 0, 1)).items[0].name, "Project 1")

    async def test_suggestions_merge_only_by_verified_file(self):
        def mock(req):
            if req.url.host == "api.curseforge.com":
                self.assertEqual(req.url.params["searchFilter"], "Blood Magic")
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {
                                "id": 8,
                                "name": "Blood Magic",
                                "latestFiles": [{"hashes": [{"algo": 1, "value": "a"}]}],
                            },
                            {"id": 99, "name": "Blood Magic"},
                        ]
                    },
                )
            self.assertNotIn("x-api-key", req.headers)
            if req.url.path.endswith("/version_files"):
                return httpx.Response(200, json={"a": {"project_id": "MrID"}})
            return httpx.Response(200, json={"hits": [{"title": "Blood Magic", "project_id": "MrID"}]})

        options = await packs.suggestions(self.client(mock), "BloodMagic")
        self.assertEqual([o.value for o in options], ["cf:8,mr:MrID", "cf:99"])

    async def test_no_untrusted_redirect_or_whole_archive(self):
        def mock(req):
            if req.url.host == "edge.forgecdn.net":
                return httpx.Response(302, headers={"Location": "https://example.com/pack"})
            self.assertEqual(req.url.host, "cdn.modrinth.com")
            return httpx.Response(200, content=b"server ignores Range")

        client = self.client(mock)
        for provider, host in [("curseforge", "edge.forgecdn.net"), ("modrinth", "cdn.modrinth.com")]:
            with self.assertRaises(ValueError):
                await manifest(client, provider, f"https://{host}/pack", 500000)
