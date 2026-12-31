import asyncio
from datetime import datetime, timezone

import httpx

from . import steam_catalog as catalog
from .models import Batch, Card, Option, SearchQuery, matches

_CDN = "https://shared.fastly.steamstatic.com/store_item_assets/"
_LANGUAGES = (
    "english",
    "german",
    "french",
    "italian",
    "koreana",
    "spanish",
    "schinese",
    "tchinese",
    "russian",
    "thai",
    "japanese",
    "portuguese",
    "polish",
    "danish",
    "dutch",
    "finnish",
    "norwegian",
    "swedish",
    "hungarian",
    "czech",
    "romanian",
    "turkish",
    "brazilian",
    "bulgarian",
    "greek",
    "arabic",
    "ukrainian",
    "latam",
    "vietnamese",
    "sc_schinese",
    "indonesian",
    "malay",
)


async def suggestions(client: httpx.AsyncClient, term: str) -> list[Option]:
    russian, english = await asyncio.gather(catalog.tag_names(client), catalog.tag_names(client, "english"))
    if not russian and not english:
        raise ValueError("Справочник тегов Steam временно недоступен")
    text = term.casefold()
    options = [
        Option(kind="tag", value=key, label=name, hint=english.get(key, ""))
        for key, name in (english | russian).items()
        if text in name.casefold() or text in english.get(key, "").casefold()
    ]
    return sorted(
        options,
        key=lambda opt: (
            not any(s.casefold().startswith(text) for s in (opt.label, opt.hint)),
            opt.label.casefold(),
        ),
    )


def _visible(item: dict) -> bool:
    return (
        item.get("success") == 1
        and item.get("visible") is True
        and not item.get("unvailable_for_country_restriction")
        and bool(item.get("name"))
    )


def _offered(item: dict) -> bool:
    return (
        bool(item.get("is_free")) or item.get("best_purchase_option", {}).get("final_price_in_cents") is not None
    )


async def _regional_details(client: httpx.AsyncClient, appids: list[int]) -> dict[int, tuple[str, dict]]:
    ru = await catalog.details(client, appids, "RU")
    selected = {appid: ("RU", item) for appid, item in ru.items() if _visible(item)}
    missing = [appid for appid in appids if appid not in selected or not _offered(ru[appid])]
    kz = await catalog.details(client, missing, "KZ")
    for appid, item in kz.items():
        if _visible(item) and (appid not in selected or _offered(item)):
            selected[appid] = ("KZ", item)
    return selected


def _assets(item: dict) -> tuple[list[str], str | None]:
    assets = item.get("assets", {})
    pattern = assets.get("asset_url_format") or ("steam/apps/%s/${FILENAME}" % item["appid"])

    def asset(key):
        filename = assets.get(key)
        return _CDN + pattern.replace("${FILENAME}", filename) if filename else None

    cover = asset("library_capsule") or asset("header")
    shots = item.get("screenshots", {}).get("all_ages_screenshots", [])
    images = [cover] if cover else []
    images.extend(_CDN + shot["filename"] for shot in shots if shot.get("filename"))
    return images, asset("raw_page_background") or asset("page_background") or asset("library_hero")


def _range(value, low, high):
    if low is None and high is None:
        return True
    return value is not None and (low is None or value >= low) and (high is None or value <= high)


def _card(
    item: dict, region: str, labels: dict[str, str], query: SearchQuery | None = None, players: int | None = None
) -> Card | None:
    tags = [str(tag) for tag in item.get("tagids", [])]
    categories = item.get("categories", {}).get("supported_player_categoryids", [])
    reviews = item.get("reviews", {}).get("summary_filtered", {})
    count = reviews.get("review_count")
    rating = reviews.get("percent_positive") if count else None
    stamp = item.get("release", {}).get("steam_release_date")
    released = datetime.fromtimestamp(stamp, timezone.utc).date() if stamp else None
    option = item.get("best_purchase_option", {})
    free = bool(item.get("is_free")) and not item.get("is_free_temporarily")
    cents = 0 if free else option.get("final_price_in_cents")
    amount = int(cents) / 100 if cents is not None else None
    discount = option.get("discount_pct", 0) if amount is not None else None
    if free:
        discount = 0  # Some free games offer discounted paid upgrades.

    if query:
        if item.get("unlisted") or item.get("type", 0) != 0:
            return None
        if query.sort == "online" and query.q.casefold() not in item["name"].casefold():
            return None
        if not matches(query.expression, lambda term: term.value in tags if "tagids" in item else None):
            return None
        if query.genres and not set(query.genres).intersection(tags):
            return None
        if query.modes and not any(set(catalog.MODES[mode]).intersection(categories) for mode in query.modes):
            return None
        if query.platforms and not any(
            item.get("platforms", {}).get("steamos_linux" if os == "linux" else os) for os in query.platforms
        ):
            return None
        if query.languages and not any(
            lang.get("supported")
            and 0 <= lang.get("elanguage", -1) < len(_LANGUAGES)
            and _LANGUAGES[lang["elanguage"]] in query.languages
            for lang in item.get("supported_languages", [])
        ):
            return None
        if query.free and not free:
            return None
        if query.price_min is not None or query.price_max is not None:
            if query.currency != ("RUB" if region == "RU" else "KZT"):
                return None
            if not _range(amount, query.price_min, query.price_max):
                return None
        if not (
            _range(discount, query.discount_min, query.discount_max)
            and _range(released, query.released_from, query.released_to)
            and _range(rating, query.rating_min, query.rating_max)
            and _range(count, query.reviews_min, query.reviews_max)
        ):
            return None

    images, background = _assets(item)
    modes = {9: "Кооператив", 20: "ММО", 49: "PvP"}
    names = [name for mode, name in modes.items() if mode in categories]
    names.extend(labels[tag] for tag in tags if tag in labels)
    price = "Бесплатно" if free else option.get("formatted_final_price")
    return Card(
        provider="steam",
        url=f"https://store.steampowered.com/app/{item['appid']}",
        name=item["name"],
        description=item.get("basic_info", {}).get("short_description", ""),
        images=images,
        background_img=background,
        tags=list(dict.fromkeys(names)),
        released=released.isoformat() if released else None,
        steam_reviews_percent=rating,
        reviews_count=count,
        players=players,
        price=price,
        discount=discount,
        region=region if region in ("RU", "KZ") else None,
    )


async def lookup(client: httpx.AsyncClient, app_id: int) -> Card | None:
    """Keep US-only games in existing collections refreshable."""
    app_id = int(app_id)
    selected, labels = await asyncio.gather(_regional_details(client, [app_id]), catalog.tag_names(client))
    if app_id in selected:
        country, item = selected[app_id]
        return _card(item, country, labels)
    legacy = (await catalog.details(client, [app_id], "US")).get(app_id, {})
    return _card(legacy, "US", labels) if _visible(legacy) else None


async def search(client: httpx.AsyncClient, query: SearchQuery, offset: int | str, limit: int) -> Batch:
    players = {}
    if query.sort == "online":
        players = await catalog.online(client)
        start = int(offset)
        sources = {i: {"RU", "KZ"} for i in list(players)[start : start + limit]}
        next_offset = start + limit if start + limit < len(players) else None
    else:
        sources, next_offset = await catalog.candidates(client, query, offset, limit)

    selected, labels = await asyncio.gather(_regional_details(client, list(sources)), catalog.tag_names(client))
    cards = []
    for appid, markets in sources.items():
        if appid in selected:
            country, item = selected[appid]
            if country not in markets:
                continue
            card = _card(item, country, labels, query, players.get(appid))
            if card:
                cards.append(card)
    return Batch(
        items=cards,
        next_offset=next_offset,
        warnings=[] if labels else ["Не удалось загрузить названия тегов Steam."],
    )
