import asyncio
import time
from functools import lru_cache

import httpx

from .models import Batch, Card, SearchQuery
from .packs_common import (
    LOADERS,
    Contents,
    compatible,
    ftb_images,
    ftb_url,
    iso,
    metadata_matches,
    refine,
)

BASE = "https://api.feed-the-beast.com/v1/modpacks/public/modpack"


async def get(client: httpx.AsyncClient, path):
    response = await client.get(f"{BASE}/{path}")
    response.raise_for_status()
    payload = response.json()
    if payload.get("status", "success") != "success":
        raise ValueError("FTB request failed")
    return payload


def _targets(file):
    targets = file.get("targets") or []
    versions = [t["version"] for t in targets if t.get("name") == "minecraft"]
    loaders = [t["name"].lower() for t in targets if t.get("type") == "modloader"]
    return versions, loaders


def _latest(project, query=None):
    releases = [
        f
        for f in project.get("versions") or []
        if not f.get("private") and (query is None or compatible(query, *_targets(f)))
    ]
    return max(releases, key=lambda f: (f.get("released") or f.get("updated") or 0, f["id"]), default={})


def card(project: dict, release: dict | None = None) -> Card:
    release = release if release is not None else _latest(project)
    versions, loaders = _targets(release)
    latest = _latest(project)
    return Card(
        provider="ftb",
        url=ftb_url(project),
        name=project["name"],
        description=project.get("synopsis") or "",
        author=", ".join(a["name"] for a in project.get("authors") or []),
        tags=[t["name"] for t in project.get("tags") or [] if t.get("name")],
        images=ftb_images(project),
        modpack_downloads=project.get("installs"),
        modpack_minecraft_version=versions[0] if versions else None,
        version=release.get("name"),
        loader=LOADERS.get(loaders[0]) if loaders else None,
        released=iso(project.get("released")),
        updated=iso(latest.get("released") or project.get("updated")),
    )


async def _catalogue(client):
    listing = await get(client, "all")
    limit = asyncio.Semaphore(8)

    async def project(key):
        try:
            async with limit:
                result = await get(client, int(key))
                return result if result.get("id") and result.get("name") else None
        except (ValueError, httpx.HTTPError):
            return None

    rows = await asyncio.gather(*(project(key) for key in listing["packs"]))
    if rows and not any(rows):
        raise ValueError("FTB catalogue unavailable")
    return [p for p in rows if p and not p.get("private")], None in rows


class _Catalogue:
    def __init__(self):
        self.refresh = None
        self.expires = 0

    async def read(self, client, wait):
        if self.refresh is None or (self.refresh.done() and time.monotonic() > self.expires):
            self.refresh = asyncio.create_task(_catalogue(client))
            self.expires = time.monotonic() + 1800
            self.refresh.add_done_callback(self._done)
        if not wait:
            await asyncio.wait([self.refresh], timeout=1.5)
            if not self.refresh.done():
                return None
        return await asyncio.shield(self.refresh)

    def _done(self, task):
        if task.cancelled() or task.exception() or task.result()[1]:
            self.expires = time.monotonic() + 30


@lru_cache(maxsize=1)
def _catalogue_for(client) -> _Catalogue:
    return _Catalogue()


async def _contents(client, release):
    if not release.get("id"):
        return Contents(set(), False)
    payload = await get(client, f"{release['project']}/{release['id']}/mods")
    mods = payload["mods"]
    ids = {str(m["curseProject"]) for m in mods if m.get("curseProject")}
    return Contents(ids, all(m.get("curseProject") for m in mods), len(mods))


async def search(client, query: SearchQuery, offset: int, limit: int) -> Batch:
    catalogue = await _catalogue_for(client).read(client, wait=query.providers == ["ftb"])
    if catalogue is None:
        return Batch(items=[], next_offset=offset)
    projects, partial = catalogue
    candidates = []
    for project in projects:
        if query.q.casefold() not in project["name"].casefold():
            continue
        file = _latest(project, query)
        if (query.versions or query.loaders) and not file:
            continue
        item = card(project, file)
        if not metadata_matches(query, item):
            continue
        rank = {"popular": project.get("plays"), "downloads": project.get("installs"), "updated": item.updated}
        candidates.append(
            (rank[query.sort] or ("" if query.sort == "updated" else 0), item, {**file, "project": project["id"]})
        )

    candidates.sort(key=lambda row: row[0], reverse=True)
    end = offset + limit
    rows = [(c, f) for _, c, f in candidates[offset:end]]
    batch = await refine(
        query, "ftb", rows, end if end < len(candidates) else None, lambda f: _contents(client, f)
    )
    if partial:
        batch.warnings.append("Часть каталога FTB временно недоступна.")
    return batch
