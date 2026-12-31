import json
import re

import httpx

from settings import settings

from .models import Batch, Card, SearchQuery
from .packs_common import (
    LOADERS,
    Contents,
    category,
    compatible,
    iso,
    refine,
    required_groups,
)
from .packs_manifest import manifest

BASE = "https://api.curseforge.com/v1"
LOADER_IDS = {"forge": 1, "fabric": 4, "quilt": 5, "neoforge": 6}
SORTS = {"popular": 1, "updated": 3, "downloads": 6}
MAX_RESULTS = 10_000


async def request(client: httpx.AsyncClient, path: str, *, data=None, **params):
    if not settings.curseforge_api_key:
        raise ValueError("CurseForge API key not configured")
    response = await client.request(
        "GET" if data is None else "POST",
        BASE + path,
        headers={"x-api-key": settings.curseforge_api_key},
        params=params,
        json=data,
        follow_redirects=False,
    )
    response.raise_for_status()
    return response.json()


async def categories(client):
    return (await request(client, "/categories", gameId=432, classId=4471))["data"]


async def mods(client, text):
    payload = await request(
        client,
        "/mods/search",
        gameId=432,
        classId=6,
        searchFilter=text,
        sortField=2,
        sortOrder="desc",
        pageSize=10,
    )
    return payload["data"]


def _targets(file):
    values = file.get("gameVersions") or []
    versions = [v for v in values if re.fullmatch(r"\d+\.\d+(?:\.\d+)?", v)]
    loaders = [v.lower() for v in values if v.lower() in LOADERS]
    return versions, loaders


def _latest(files):
    return max(files, key=lambda f: (f.get("fileDate") or "", f.get("id", 0)), default={})


def card(project: dict, release: dict | None = None) -> Card:
    release = release if release is not None else _latest(project.get("latestFiles") or [])
    versions, loaders = _targets(release)
    logo = project.get("logo") or {}
    images = [logo.get("url") or logo.get("thumbnailUrl")]
    images.extend(i.get("url") or i.get("thumbnailUrl") for i in project.get("screenshots") or [])
    return Card(
        provider="curseforge",
        url=f"https://www.curseforge.com/minecraft/modpacks/{project['slug']}",
        name=project["name"],
        description=project.get("summary") or "",
        author=", ".join(a["name"] for a in project.get("authors") or []),
        tags=[c["name"] for c in project.get("categories") or [] if c.get("id") != 4471],
        images=list(dict.fromkeys(i for i in images if i)),
        modpack_downloads=project.get("downloadCount"),
        modpack_minecraft_version=versions[0] if versions else None,
        version=release.get("displayName"),
        loader=LOADERS[loaders[0]] if loaders else None,
        released=iso(project.get("dateCreated")),
        updated=iso(project.get("dateReleased") or project.get("dateModified")),
    )


async def _releases(client, projects, query):
    """Match both constraints on one file. Older MC builds may be index-only."""
    candidates = []
    missing = set()
    for project in projects:
        known = {f["id"]: f for f in project.get("latestFiles") or [] if not f.get("isServerPack")}
        ids = set(known)
        if query.versions or query.loaders or not known:
            for index in project.get("latestFilesIndexes") or []:
                if query.versions and index.get("gameVersion") not in query.versions:
                    continue
                if query.loaders and index.get("modLoader") not in {LOADER_IDS[k] for k in query.loaders}:
                    continue
                ids.add(index["fileId"])
        missing.update(ids - known.keys())
        candidates.append((known, ids))

    extra = {}
    file_ids = sorted(missing)
    for start in range(0, len(file_ids), 50):
        payload = await request(client, "/mods/files", data={"fileIds": file_ids[start : start + 50]})
        extra.update((f["id"], f) for f in payload["data"] if not f.get("isServerPack"))

    releases = []
    for known, ids in candidates:
        files = (known.get(key) or extra.get(key) for key in ids)
        releases.append(_latest(f for f in files if f and compatible(query, *_targets(f))))
    return releases


async def _contents(client, release, count):
    url = release.get("downloadUrl")
    if url:
        files, overrides, n = await manifest(client, "curseforge", url, release["fileLength"], count)
        ids = {str(f["projectID"]) for f in files if isinstance(f, dict) and f.get("projectID")}
        return Contents(ids, not overrides and len(ids) == len(files), n)

    refs = {str(d["modId"]) for d in release.get("dependencies") or [] if d.get("relationType") in (1, 3, 6)}
    return Contents(refs, False)


async def search(client, query: SearchQuery, offset: int, limit: int) -> Batch:
    limit = min(limit, 50, MAX_RESULTS - offset)
    if limit <= 0:
        return Batch(items=[], next_offset=None)
    params = dict(
        gameId=432,
        classId=4471,
        sortField=SORTS[query.sort],
        sortOrder="desc",
        index=offset,
        pageSize=limit,
    )
    if query.q or query.author:
        params["searchFilter"] = query.q or query.author
    if len(query.versions) == 1:
        params["gameVersion"] = query.versions[0]
    elif 1 < len(query.versions) <= 4:
        params["gameVersions"] = json.dumps(query.versions, separators=(",", ":"))
    if len(query.loaders) == 1:
        params["modLoaderType"] = LOADER_IDS[query.loaders[0]]
    elif query.loaders:
        params["modLoaderTypes"] = json.dumps([LOADER_IDS[k] for k in query.loaders])
    groups = required_groups(query.expression, lambda t: category(t.value) if t.kind == "category" else None)
    required = {next(iter(group)) for group in groups if len(group) == 1}
    if required:
        ids = [c["id"] for c in await categories(client) if category(c["name"]) in required]
        if ids:
            params["categoryIds"] = json.dumps(ids[:10])

    payload = await request(client, "/mods/search", **params)
    projects = payload["data"]
    total = min((payload.get("pagination") or {}).get("totalCount", MAX_RESULTS), MAX_RESULTS)
    end = offset + len(projects)
    next_offset = end if projects and end < total else None
    releases = await _releases(client, projects, query)
    rows = []
    for project, release in zip(projects, releases, strict=True):
        if not release and (query.versions or query.loaders):
            continue
        item = card(project, release)
        versions, loaders = _targets(release)
        if query.versions:
            item.modpack_minecraft_version = next((v for v in query.versions if v in versions), None)
        if query.loaders:
            item.loader = next((LOADERS[k] for k in query.loaders if k in loaders), None)
        rows.append((item, release))
    count = query.mods_min is not None or query.mods_max is not None
    batch = await refine(query, "curseforge", rows, next_offset, lambda f: _contents(client, f, count))
    if end >= MAX_RESULTS:
        batch.warnings.append("Достигнут предел выдачи CurseForge. Уточните фильтры.")
    return batch
