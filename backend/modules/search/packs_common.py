import asyncio
import re
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from itertools import islice, product

import httpx

from .models import Batch, Card, Group, SearchQuery, Term, evaluate, terms

LOADERS = {"forge": "Forge", "neoforge": "NeoForge", "quilt": "Quilt", "fabric": "Fabric"}
SOURCE_NAMES = {"curseforge": "CurseForge", "ftb": "FTB", "modrinth": "Modrinth"}
ALIASES = {
    "technology": "tech",
    "questing": "quests",
    "combat-pvp": "combat",
    "adventure-and-rpg": "adventure",
    "small-light": "lightweight",
}


def category(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.casefold()).strip("-")
    return ALIASES.get(slug, slug)


def required_groups(
    node: Group | Term | None,
    key: Callable[[Term], str | None],
    negated=False,
) -> list[set[str]]:
    if node is None:
        return []
    negated ^= node.negated
    if isinstance(node, Term):
        value = key(node)
        return [{value}] if value and not negated else []
    parts = [required_groups(child, key, negated) for child in node.children]
    if (node.op == "and") != negated:
        return [clause for part in parts for clause in part][:8]
    return [set().union(*combo) for combo in islice(product(*parts), 8)]


def ftb_url(project: dict) -> str:
    return f"https://www.feed-the-beast.com/modpacks/{project['id']}"


def ftb_images(project: dict) -> list[str]:
    art = sorted(project.get("art") or [], key=lambda row: row.get("type") != "square")
    return list(dict.fromkeys(row["url"] for row in art if row.get("url")))


def iso(value: str | int | date | None) -> str | None:
    if isinstance(value, str):
        return value[:10] or None
    if isinstance(value, date):
        return value.isoformat()
    if value:
        return datetime.fromtimestamp(value, tz=UTC).date().isoformat()
    return None


def in_range(value, minimum, maximum):
    if minimum is None and maximum is None:
        return True
    return value is not None and (minimum is None or value >= minimum) and (maximum is None or value <= maximum)


def compatible(query: SearchQuery, versions: list[str], loaders: list[str]) -> bool:
    return (not query.versions or not set(query.versions).isdisjoint(versions)) and (
        not query.loaders or not set(query.loaders).isdisjoint(loaders)
    )


def mod_id(term: Term, provider: str) -> str | None:
    prefix = "mr:" if provider == "modrinth" else "cf:"
    for part in term.value.split(","):
        if part.startswith(prefix):
            value = part[len(prefix) :]
            pattern = r"[a-zA-Z0-9]{1,24}" if prefix == "mr:" else r"\d{1,12}"
            if re.fullmatch(pattern, value):
                return value
    return None


@dataclass
class Contents:
    ids: set[str]
    complete: bool
    count: int | None = None


def _check(query: SearchQuery, card: Card, contents: Contents | None = None) -> bool | None:
    categories = {category(tag) for tag in card.tags}

    def member(term: Term):
        if term.kind == "category":
            return category(term.value) in categories if categories else None
        key = mod_id(term, card.provider)
        if not key or contents is None:
            return None
        if key in contents.ids:
            return True
        return False if contents.complete else None

    return evaluate(query.expression, member)


def metadata_matches(query: SearchQuery, card: Card) -> bool:
    return (
        query.author.casefold() in (card.author or "").casefold()
        and in_range(card.modpack_downloads, query.downloads_min, query.downloads_max)
        and in_range(card.released, iso(query.released_from), iso(query.released_to))
        and in_range(card.updated, iso(query.updated_from), iso(query.updated_to))
        and _check(query, card) is not False
    )


_releases: OrderedDict[tuple[str, str], Contents] = OrderedDict()


async def refine(
    query: SearchQuery,
    provider: str,
    rows: list[tuple[Card, dict]],
    next_offset: int | None,
    inspect: Callable[[dict], Awaitable[Contents]],
) -> Batch:
    result = Batch(items=[], next_offset=next_offset)
    if rows and query.sort in ("downloads", "updated"):
        last = rows[-1][0]
        if query.sort == "downloads":
            result.boundary = last.modpack_downloads
            minimum = query.downloads_min
        else:
            result.boundary = last.updated
            minimum = iso(query.updated_from)
        if result.boundary is not None and minimum is not None and result.boundary < minimum:
            result.next_offset = None
    requires_count = query.mods_min is not None or query.mods_max is not None
    has_mod_ids = any(t.kind == "mod" and mod_id(t, provider) for t in terms(query.expression))
    concurrency = asyncio.Semaphore(5)

    async def accept(card: Card, release: dict) -> Card | None:
        if not metadata_matches(query, card):
            return None
        predicate = _check(query, card)
        if predicate is True and not requires_count:
            return card

        info = None
        if requires_count or has_mod_ids:
            key = card.url, str(release.get("id"))
            cacheable = provider != "curseforge" and bool(release.get("id"))
            if cacheable and key in _releases:
                info = _releases[key]
                _releases.move_to_end(key)
            else:
                try:
                    async with concurrency, asyncio.timeout(6):
                        info = await inspect(release)
                except (httpx.HTTPError, TimeoutError, ValueError, KeyError, OSError):
                    info = None
                if cacheable and info and info.complete and info.count is not None:
                    _releases[key] = info
                    if len(_releases) > 512:
                        _releases.popitem(last=False)
        if info:
            card.mod_count = info.count
            predicate = _check(query, card, info)

        if predicate is False:
            return None
        if predicate is None or (requires_count and card.mod_count is None):
            if not result.warnings:
                result.warnings.append("Пропущены сборки, для которых не удалось проверить состав.")
            return None
        if in_range(card.mod_count, query.mods_min, query.mods_max):
            return card
        return None

    cards = await asyncio.gather(*(accept(*row) for row in rows))
    result.items = [card for card in cards if card]
    return result
