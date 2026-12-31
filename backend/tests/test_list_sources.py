import unittest
from unittest.mock import patch

import httpx

from modules.lists.list_item_metadata_parser import InvalidListItemSourceError, ListItemMetadataParser


class ListSourceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.parser = ListItemMetadataParser()

    def test_normalization_keeps_provider_and_id_case(self):
        examples = [
            ("https://store.steampowered.com/app/620/Portal_2/?l=russian", "steam:620"),
            ("https://www.curseforge.com/minecraft/modpacks/Example/files/1", "modpack:example"),
            ("https://modrinth.com/modpack/AaBbCcDd/versions", "modrinth:AaBbCcDd"),
            ("https://modrinth.com/modpack/Pack%2B1.2", "modrinth:Pack+1.2"),
            ("https://feed-the-beast.com/modpacks/100-ftb-stoneblock-3", "ftb:100"),
        ]
        for url, expected in examples:
            with self.subTest(url=url):
                source = self.parser.resolve_source(url)
                self.assertEqual(source.source_key, expected)
                self.assertEqual(self.parser.resolve_source(source.normalized_url), source)
        for url in [
            "https://modrinth.com/mod/create",
            "https://modrinth.com/modpack/%2e%2e",
            "https://www.curseforge.com/minecraft/modpacks/no\x00match",
            "https://store.steampowered.com.example.org/app/620",
            "https://notcurseforge.com/minecraft/modpacks/test",
            "https://www.feed-the-beast.com/modpacks/wrong",
        ]:
            with self.assertRaises(InvalidListItemSourceError):
                self.parser.resolve_source(url)

    def mock_api(self, handler):
        return patch(
            "modules.lists.list_item_metadata_parser.create_client",
            side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )

    async def test_modrinth_slug_and_id_resolve_to_one_record(self):
        def handler(request):
            self.assertEqual(request.url.host, "api.modrinth.com")
            return httpx.Response(200, json={
                "id": "aBcD1234", "title": "Project", "project_type": "modpack",
                "categories": ["adventure"], "additional_categories": ["adventure", "magic"],
                "icon_url": "icon_96.webp", "raw_icon_url": "icon.png",
                "gallery": [{"url": "small.jpg", "raw_url": "full.jpg"}],
                "game_versions": ["1.21.10", "1.21.9"], "downloads": 7,
            })

        with self.mock_api(handler):
            metadata = await self.parser.parse("https://modrinth.com/modpack/my-pack")
            self.assertEqual(metadata, await self.parser.parse(metadata.normalized_url))
        self.assertEqual(metadata.source_key, "modrinth:aBcD1234")
        self.assertEqual(metadata.normalized_url, "https://modrinth.com/modpack/aBcD1234")
        self.assertEqual(metadata.modpack_minecraft_version, "1.21.10")
        self.assertEqual(metadata.tags, ["Adventure", "Magic"])
        self.assertEqual(metadata.images, ["icon.png", "full.jpg"])

    async def test_ftb_project_uses_numeric_id(self):
        def handler(request):
            self.assertEqual(request.url.path, "/v1/modpacks/public/modpack/100")
            return httpx.Response(200, json={
                "id": 100, "name": "StoneBlock", "installs": 701, "tags": [{"name": "Magic"}],
                "art": [{"type": "square", "url": "cover.png"}],
                "versions": [{
                    "id": 1, "name": "1.11", "released": 1700000000,
                    "targets": [{"type": "game", "name": "minecraft", "version": "1.18.2"}],
                }],
            })

        with self.mock_api(handler):
            metadata = await self.parser.parse("https://www.feed-the-beast.com/modpacks/100-stoneblock")
        self.assertEqual(metadata.source_key, "ftb:100")
        self.assertEqual(metadata.normalized_url, "https://www.feed-the-beast.com/modpacks/100")
        self.assertEqual(metadata.modpack_minecraft_version, "1.18.2")
        self.assertEqual(metadata.modpack_downloads, 701)
        self.assertEqual(metadata.images, ["cover.png"])

    async def test_curseforge_uses_exact_slug(self):
        def handler(request):
            self.assertEqual(request.url.params["slug"], "example")
            return httpx.Response(200, json={"data": [
                {"id": 123, "name": "Wrong", "slug": "example-plus", "downloadCount": 1000},
                {"id": 124, "name": "Correct", "slug": "example", "summary": "Description"},
            ]})

        with self.mock_api(handler), patch("modules.search.curseforge.settings") as config:
            config.curseforge_api_key = "test"
            metadata = await self.parser.parse("https://www.curseforge.com/minecraft/modpacks/Example")
        self.assertEqual(metadata.name, "Correct")
        self.assertEqual(metadata.source_key, "modpack:example")

    async def test_missing_or_unrelated_project_is_rejected(self):
        for response in [httpx.Response(404), httpx.Response(200, json={"project_type": "mod"})]:
            with self.mock_api(lambda req: response), self.assertRaises(InvalidListItemSourceError):
                await self.parser.parse("https://modrinth.com/modpack/create")
