import asyncio
import json
import re
from datetime import UTC, datetime

import httpx

from .models import Batch, Card, SearchQuery
from .packs_common import (
    LOADERS,
    Contents,
    category,
    compatible,
    iso,
    mod_id,
    refine,
    required_groups,
)
from .packs_manifest import manifest

BASE = "https://api.modrinth.com/v2"
SORTS = {"popular": "relevance", "updated": "updated", "downloads": "downloads"}


async def request(client, path: str, **params):
    response = await client.get(BASE + path, params=params)
    response.raise_for_status()
    return response.json()


async def mods(client, text):
    return (await request(client, "/search", facets='[["project_type:mod"]]', query=text, limit=10))["hits"]


async def projects_for_hashes(client, hashes: list[str]):
    response = await client.post(BASE + "/version_files", json={"hashes": hashes, "algorithm": "sha1"})
    response.raise_for_status()
    return {k: v["project_id"] for k, v in response.json().items() if v.get("project_id")}


def _compatible(file, query):
    return compatible(query, file.get("game_versions") or [], file.get("loaders") or [])


async def _releases(client, hits, query):
    ids = list(dict.fromkeys(hit["latest_version"] for hit in hits if hit.get("latest_version")))
    versions = await request(client, "/versions", ids=json.dumps(ids)) if ids else []
    by_id = {v["id"]: v for v in versions}

    async def latest(hit):
        file = by_id.get(hit.get("latest_version"))
        if file and file["project_id"] == hit["project_id"] and _compatible(file, query):
            return file
        params = {}
        if query.versions:
            params["game_versions"] = json.dumps(query.versions)
        if query.loaders:
            params["loaders"] = json.dumps(query.loaders)
        files = await request(client, f"/project/{hit['project_id']}/version", **params)
        return max(
            (v for v in files if _compatible(v, query)),
            key=lambda v: v["date_published"],
            default={},
        )

    return await asyncio.gather(*(latest(h) for h in hits))


def _card(hit, file, query):
    versions = [v for v in file.get("game_versions", []) if not query.versions or v in query.versions]
    loaders = [k for k in file.get("loaders", []) if not query.loaders or k in query.loaders]
    images = [hit.get("icon_url"), hit.get("featured_gallery"), *(hit.get("gallery") or [])]
    return Card(
        provider="modrinth",
        url=f"https://modrinth.com/modpack/{hit['project_id']}",
        name=hit["title"],
        description=hit.get("description") or "",
        author=hit.get("author"),
        modpack_downloads=hit.get("downloads"),
        modpack_minecraft_version=versions[-1] if versions else None,
        version=file.get("version_number"),
        loader=LOADERS.get(loaders[0]) if loaders else None,
        tags=[c.replace("-", " ").capitalize() for c in hit.get("categories") or [] if c not in LOADERS],
        images=list(dict.fromkeys(i for i in images if i)),
        released=iso(hit.get("date_created")),
        updated=iso(hit.get("date_modified")),
    )


async def _full_size_icons(client, cards: list[Card]) -> None:
    by_id = {card.url.rsplit("/", 1)[-1]: card for card in cards if card.images and "_96." in card.images[0]}
    if not by_id:
        return
    try:
        async with asyncio.timeout(2):
            projects = await request(client, "/projects", ids=json.dumps(list(by_id)))
            for project in projects:
                if project["id"] in by_id and project.get("raw_icon_url"):
                    by_id[project["id"]].images[0] = project["raw_icon_url"]
    except (TimeoutError, httpx.HTTPError, ValueError, KeyError, TypeError):
        return


async def _contents(client, release, count):
    embedded = [d for d in release.get("dependencies") or [] if d["dependency_type"] == "embedded"]
    ids = {d["project_id"] for d in embedded if d.get("project_id")}
    complete = bool(embedded) and all(d.get("project_id") for d in embedded)
    if complete and not count:
        return Contents(ids, True)

    packs = [f for f in release.get("files") or [] if f.get("filename", "").endswith(".mrpack")]
    if not packs:
        return Contents(ids, complete)
    pack = next((f for f in packs if f.get("primary")), packs[0])
    try:
        files, overrides, _ = await manifest(client, "modrinth", pack["url"], pack["size"])
    except (httpx.HTTPError, ValueError, KeyError):
        return Contents(ids, complete)
    mods = [f for f in files if isinstance(f, dict) and f.get("path", "").startswith("mods/")]
    unresolved = []
    resolved = 0
    for mod in mods:
        for link in mod.get("downloads") or []:
            match = re.match(r"https://cdn\.modrinth\.com/data/([a-zA-Z0-9]+)/versions/", link)
            if match:
                ids.add(match[1])
                resolved += 1
                break
        else:
            sha1 = (mod.get("hashes") or {}).get("sha1", "")
            if re.fullmatch(r"[a-fA-F0-9]{40}", sha1):
                unresolved.append(sha1)
    if unresolved and len(unresolved) <= 500:
        try:
            lookup = await projects_for_hashes(client, unresolved)
            ids.update(lookup.values())
            resolved += sum(key in lookup for key in unresolved)
        except httpx.HTTPError:
            pass
    return Contents(ids, not overrides and resolved == len(mods), len(mods) + overrides)


def _category_filter(term):
    if term.kind == "category":
        value = category(term.value)
        return "categories:" + {"tech": "technology"}.get(value, value)


def _facets(query):
    facets = [["project_type:modpack"]]
    if query.versions:
        facets.append([f"versions:{v}" for v in query.versions if re.fullmatch(r"[\w.+-]+", v)])
    if query.loaders:
        facets.append([f"categories:{v}" for v in query.loaders])
    for field, low, high in [
        ("created_timestamp", query.released_from, query.released_to),
        ("modified_timestamp", query.updated_from, query.updated_to),
    ]:
        if low:
            facets.append([f"{field}>={int(datetime.combine(low, datetime.min.time(), UTC).timestamp())}"])
        if high:
            facets.append([f"{field}<={int(datetime.combine(high, datetime.max.time(), UTC).timestamp())}"])
    if query.downloads_min is not None:
        facets.append([f"downloads>={query.downloads_min}"])
    if query.downloads_max is not None:
        facets.append([f"downloads<={query.downloads_max}"])

    groups = required_groups(query.expression, lambda t: mod_id(t, "modrinth") if t.kind == "mod" else None)
    filters = required_groups(query.expression, _category_filter)
    filters += [{f"embedded_dependency_project_ids:{key}" for key in group} for group in groups]
    combinations = max(len(query.versions), 1) * max(len(query.loaders), 1)
    for clause in filters:
        if combinations * len(clause) <= 128:
            facets.append(sorted(clause))
            combinations *= len(clause)
    return [f for f in facets if f]


async def search(client, query: SearchQuery, offset: int, limit: int) -> Batch:
    params = dict(offset=offset, limit=limit, index=SORTS[query.sort], query=query.q)
    facets = _facets(query)
    try:
        payload = await request(client, "/search", facets=json.dumps(facets), **params)
    except httpx.HTTPStatusError as error:
        if error.response.status_code != 400 or not facets[-1][0].startswith("embedded_dependency_project_ids:"):
            raise
        fallback = [group for group in facets if not group[0].startswith("embedded_dependency_project_ids:")]
        payload = await request(client, "/search", facets=json.dumps(fallback), **params)

    hits = payload["hits"]
    end = offset + len(hits)
    next_offset = end if hits and end < payload["total_hits"] else None
    releases = await _releases(client, hits, query)
    rows = [
        (_card(hit, file, query), file)
        for hit, file in zip(hits, releases, strict=True)
        if file or not (query.versions or query.loaders)
    ]
    count = query.mods_min is not None or query.mods_max is not None
    result = await refine(query, "modrinth", rows, next_offset, lambda f: _contents(client, f, count))
    await _full_size_icons(client, result.items)
    return result
