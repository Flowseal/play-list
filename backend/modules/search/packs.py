import asyncio
import re

import httpx

from . import curseforge, ftb, modrinth
from .models import Batch, Option, SearchQuery, terms
from .packs_common import LOADERS, SOURCE_NAMES, category, mod_id

PROVIDERS = {"ftb": ftb, "curseforge": curseforge, "modrinth": modrinth}


async def search(client: httpx.AsyncClient, query: SearchQuery, provider: str, offset: int, limit: int) -> Batch:
    conditions = terms(query.expression)
    if conditions and all(t.kind == "mod" and not mod_id(t, provider) for t in conditions):
        return Batch(
            items=[],
            next_offset=None,
            warnings=[f"Для выбранных модов нет идентификаторов {SOURCE_NAMES[provider]}."],
        )
    return await PROVIDERS[provider].search(client, query, offset, limit)


async def _optional(call):
    try:
        async with asyncio.timeout(5):
            return await call
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError):
        return []


async def facets(client: httpx.AsyncClient) -> list[Option]:
    cfs, mrs, ftbs, versions = await asyncio.gather(
        _optional(curseforge.categories(client)),
        _optional(modrinth.request(client, "/tag/category")),
        _optional(ftb.get(client, "tags")),
        _optional(modrinth.request(client, "/tag/game_version")),
    )
    versions = {v["version"] for v in versions if v.get("version_type") == "release"}
    labels = [r["name"] for r in cfs]
    labels.extend(r["name"].replace("-", " ").capitalize() for r in mrs if r["project_type"] == "modpack")
    for row in ftbs.get("tags", []) if ftbs else []:
        name = row["name"]
        if re.fullmatch(r"\d+\.\d+(?:\.\d+)?", name):
            versions.add(name)
        elif name.lower() not in LOADERS:
            labels.append(name)
    categories = {}
    for label in labels:
        if value := category(label):
            categories.setdefault(value, Option(kind="category", value=value, label=label))
    ordered = sorted(
        (v for v in versions if re.fullmatch(r"\d+\.\d+(?:\.\d+)?", v)),
        key=lambda v: tuple(map(int, v.split("."))),
        reverse=True,
    )
    return [
        *sorted(categories.values(), key=lambda o: o.label.casefold()),
        *(Option(kind="version", value=v, label=v) for v in ordered),
    ]


def _hashes(mod):
    return [
        h["value"]
        for f in mod.get("latestFiles") or []
        for h in f.get("hashes") or []
        if h.get("algo") == 1 and h.get("value")
    ][:3]


async def suggestions(client: httpx.AsyncClient, term: str) -> list[Option]:
    text = re.sub(r"(?<=[a-z])(?=[A-Z][a-z])", " ", term.strip())
    cf, mr = await asyncio.gather(_optional(curseforge.mods(client, text)), _optional(modrinth.mods(client, text)))
    hashes = list(dict.fromkeys(h for mod in cf for h in _hashes(mod)))
    mapping = (await _optional(modrinth.projects_for_hashes(client, hashes)) or {}) if hashes else {}
    used = set()
    options = []
    for mod in cf:
        ids = {mapping[h] for h in _hashes(mod) if h in mapping}
        project = next(iter(ids)) if len(ids) == 1 else None
        author = next((a["name"] for a in mod.get("authors") or []), "")
        sources = "CurseForge · FTB"
        value = f"cf:{mod['id']}"
        if project:
            used.add(project)
            value += f",mr:{project}"
            sources += " · Modrinth"
        hint = " · ".join(filter(None, [author, sources]))
        options.append(Option(kind="mod", value=value, label=mod["name"].strip()[:300], hint=hint))
    for hit in mr:
        if hit["project_id"] not in used:
            hint = " · ".join(filter(None, [hit.get("author"), "Modrinth"]))
            options.append(
                Option(kind="mod", value=f"mr:{hit['project_id']}", label=hit["title"].strip()[:300], hint=hint)
            )

    def relevance(option):
        label = option.label.strip().casefold()
        return label != text.casefold(), not label.startswith(text.casefold()), "," not in option.value

    return sorted(options, key=relevance)
