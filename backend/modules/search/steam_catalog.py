import asyncio
import html
import json
import re
import time
from dataclasses import dataclass
from datetime import datetime, time as day_time, timezone

import httpx

from .models import Group, SearchQuery, Term

MODES = {"single": [2], "coop": [9, 38, 39], "multi": [1, 20, 24, 27, 36, 37, 49]}
_API = "https://api.steampowered.com"
_STORE_SEARCH = "https://store.steampowered.com/search/results/"
_TAGS: dict[str, tuple[float, dict[str, str]]] = {}
_DETAILS = {
    "include_basic_info": True,
    "include_assets": True,
    "include_screenshots": True,
    "include_reviews": True,
    "include_tag_count": 20,
    "include_release": True,
    "include_platforms": True,
    "include_supported_languages": True,
}


async def _api(client: httpx.AsyncClient, method: str, **data) -> dict:
    response = await client.get(
        f"{_API}/{method}/v1/",
        params={"input_json": json.dumps(data, separators=(",", ":"))},
    )
    response.raise_for_status()
    payload = response.json()
    result = payload.get("response") if isinstance(payload, dict) else None
    if not isinstance(result, dict):
        raise ValueError("Некорректный ответ Steam")
    return result


async def tag_names(client: httpx.AsyncClient, language: str = "russian") -> dict[str, str]:
    expires, cached = _TAGS.get(language, (0, {}))
    if time.monotonic() < expires:
        return cached
    try:
        data = await _api(client, "IStoreService/GetTagList", language=language)
        tags = {str(t["tagid"]): t["name"] for t in data["tags"] if t.get("name")}
    except (httpx.HTTPError, ValueError, KeyError):
        return cached
    if not tags:
        return cached
    _TAGS[language] = time.monotonic() + 86400, tags
    return tags


def _context(country: str) -> dict:
    return {"language": "russian", "country_code": country}


async def details(client: httpx.AsyncClient, appids: list[int], country: str) -> dict[int, dict]:
    if not appids:
        return {}
    data = await _api(
        client,
        "IStoreBrowseService/GetItems",
        ids=[{"appid": appid} for appid in appids],
        context=_context(country),
        data_request=_DETAILS,
    )
    return {item["appid"]: item for item in data["store_items"] if item.get("appid")}


async def online(client: httpx.AsyncClient) -> dict[int, int]:
    result = await _api(client, "ISteamChartsService/GetGamesByConcurrentPlayers", context=_context("RU"))
    return {row["appid"]: row["concurrent_in_game"] for row in result["ranks"][:100]}


def _required_tags(node: Group | Term | None) -> list[list[int]]:
    if not node or node.negated:
        return []
    if isinstance(node, Term):
        return [[int(node.value)]] if re.fullmatch(r"[0-9]{1,9}", node.value) else []
    groups = [_required_tags(child) for child in node.children]
    if node.op == "and":
        return [group for child in groups for group in child]
    if not all(groups):
        return []
    return [sorted({tag for child in groups for group in child for tag in group})]


def _groups(query: SearchQuery) -> list[list[int]]:
    groups = _required_tags(query.expression)
    if query.genres:
        groups.append([int(tag) for tag in query.genres if re.fullmatch(r"[0-9]{1,9}", tag)])
    return [group for group in groups if group]


def _filters(query: SearchQuery) -> dict:
    result = {"type_filters": {"include_games": True}}
    groups = _groups(query)
    if groups:
        result["tagids_must_match"] = [{"tagids": group} for group in groups]
    if query.modes:
        result["categoryids_must_match"] = [
            {"categoryids": [code for mode in query.modes for code in MODES[mode]]},
        ]
    if len(query.platforms) == 1:
        result["platform_filter"] = {f"include_{query.platforms[0]}": True}
    if query.free or query.discount_min:
        result["price_filters"] = {
            "only_free_items": query.free,
            "min_discount_percent": query.discount_min or 0,
        }
    if query.released_from or query.released_to:
        release = {"release_date_type": 1}
        for field, day, at in [
            ("start_date", query.released_from, day_time.min),
            ("end_date", query.released_to, day_time.max),
        ]:
            if day:
                stamp = int(datetime.combine(day, at, timezone.utc).timestamp())
                if 0 < stamp <= 0x7FFFFFFF:
                    release[field] = stamp
        if len(release) > 1:
            result["release_date_filter"] = release
    return result


def _text_filters(query: SearchQuery) -> dict:
    params = {}
    required = [str(group[0]) for group in _groups(query) if len(group) == 1]
    if required:
        params["tags"] = ",".join(required)
    if query.free:
        params["maxprice"] = "free"
    if query.discount_min:
        params["specials"] = "1"
    if len(query.platforms) == 1:
        params["os"] = {"windows": "win", "linux": "linux", "mac": "mac"}[query.platforms[0]]
    if len(query.languages) == 1:
        params["supportedlang"] = query.languages[0]
    return params


@dataclass
class _Page:
    ids: list[int]
    position: int
    total: int
    names: dict[int, str]

    def advance(self):
        self.position += 1
        self.ids.pop(0)

    @property
    def next_offset(self):
        return self.position if self.position < self.total else -1


async def _page(client: httpx.AsyncClient, query: SearchQuery, country: str, start: int, limit: int) -> _Page:
    if start < 0:
        return _Page([], 0, 0, {})
    if not query.q:
        result = await _api(
            client,
            "IStoreQueryService/Query",
            query_name="store",
            context=_context(country),
            query={"start": start, "count": limit, "sort": 11, "filters": _filters(query)},
        )
        total = result["metadata"]["total_matching_records"]
        ids = [row["appid"] for row in result.get("ids", [])]
        return _Page(ids, start, total if ids else start, {})

    base = start // 25 * 25
    response = await client.get(
        _STORE_SEARCH,
        params={
            "cc": country,
            "l": "russian",
            "category1": 998,
            "infinite": 1,
            "term": query.q,
            "start": base,
            "count": 25,
            **_text_filters(query),
        },
    )
    response.raise_for_status()
    data = response.json()
    rows = re.findall(r'data-ds-itemkey="([^"]+)"(.*?)</a>', data["results_html"], re.S)
    if not rows and data["total_count"] > start:
        raise ValueError("Не удалось прочитать результаты поиска Steam")
    ids, names = [], {}
    for key, body in rows[start - base :]:
        appid = int(key[4:]) if re.fullmatch(r"App_[0-9]+", key) else 0
        ids.append(appid)
        title = re.search(r'<span class="title">([^<]*)</span>', body)
        if title:
            names[appid] = html.unescape(title[1]).casefold()
    return _Page(ids, start, data["total_count"] if ids else start, names)


async def candidates(
    client: httpx.AsyncClient,
    query: SearchQuery,
    offset: int | str,
    limit: int,
) -> tuple[dict[int, set[str]], str | None]:
    if isinstance(offset, int):
        starts = (offset, offset)
    else:
        ru_start, kz_start = offset.split(":")
        starts = (int(ru_start) - 1, int(kz_start) - 1)
    ru, kz = await asyncio.gather(
        _page(client, query, "RU", starts[0], limit * 2),
        _page(client, query, "KZ", starts[1], limit * 2),
    )
    term = query.q.casefold()

    def rank(page: _Page):
        title = page.names.get(page.ids[0], "")
        return title != term, not title.startswith(term), page.position

    selected: dict[int, set[str]] = {}
    while len(selected) < limit and (ru.ids or kz.ids):
        if not ru.ids or not kz.ids:
            full, empty = (ru, kz) if ru.ids else (kz, ru)
            if empty.next_offset >= 0:
                break
            chosen = full
        elif not term and (ru.ids[0] in kz.ids) != (kz.ids[0] in ru.ids):
            chosen = kz if ru.ids[0] in kz.ids else ru
        else:
            chosen = min(ru, kz, key=rank)
        appid = chosen.ids[0]
        for country, page in (("RU", ru), ("KZ", kz)):
            if page.ids and page.ids[0] == appid:
                if appid:
                    if country == "RU" and appid in selected:
                        selected[appid] = selected.pop(appid)
                    selected.setdefault(appid, set()).add(country)
                page.advance()
    cursor = None if ru.next_offset == kz.next_offset == -1 else f"{ru.next_offset + 1}:{kz.next_offset + 1}"
    return selected, cursor
