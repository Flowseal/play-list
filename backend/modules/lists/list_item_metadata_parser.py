import asyncio
import html
import re
import requests
import json
import os
from dataclasses import dataclass
from urllib.parse import urlparse, quote, urlencode


class InvalidListItemSourceError(ValueError):
    pass


@dataclass
class ParsedSourceRef:
    source_type: str
    source_key: str
    normalized_url: str


@dataclass
class ParsedListItemMetadata:
    name: str
    source_type: str
    source_key: str
    normalized_url: str
    description: str
    tags: list[str]
    images: list[str]
    steam_reviews_percent: int | None = None
    modpack_downloads: int | None = None
    modpack_minecraft_version: str | None = None


class ListItemMetadataParser:
    STEAM_PREFIX = "https://store.steampowered.com/app/"
    MODPACK_PREFIX = "https://www.curseforge.com/minecraft/modpacks/"
    CURSEFORGE_API_BASE = "https://api.curseforge.com/v1"
    CURSEFORGE_GAME_ID = 432
    CURSEFORGE_MODPACK_CLASS_ID = 4471
    CURSEFORGE_API_KEY = os.getenv(
        "CURSEFORGE_API_KEY",
        "$2a$10$wuAJuNZuted3NORVmpgUC.m8sI.pv1tOPKZyBgLFGjxFp/br0lZCC",
    )

    def resolve_source(self, url: str) -> ParsedSourceRef:
        parsed = urlparse(url.strip())
        host = (parsed.netloc or "").lower()
        path = (parsed.path or "").rstrip("/")

        if "store.steampowered.com" in host:
            match = re.search(r"/app/(\d+)", path)
            if not match:
                raise InvalidListItemSourceError("Ссылка Steam некорректна.")

            app_id = match.group(1)
            return ParsedSourceRef(
                source_type="steam",
                source_key=f"steam:{app_id}",
                normalized_url=f"https://store.steampowered.com/app/{app_id}",
            )

        if "curseforge.com" in host:
            match = re.search(r"/minecraft/modpacks/([^/?#]+)", path)
            if not match:
                raise InvalidListItemSourceError("Ссылка Curseforge modpack некорректна.")

            slug = match.group(1).lower()
            return ParsedSourceRef(
                source_type="modpack",
                source_key=f"modpack:{slug}",
                normalized_url=f"https://www.curseforge.com/minecraft/modpacks/{slug}",
            )

        raise InvalidListItemSourceError("Поддерживаются только Steam и Curseforge modpack ссылки.")

    async def parse(self, url: str) -> ParsedListItemMetadata:
        source = self.resolve_source(url)
        match source.source_type:
            case "steam":
                return await self._build_steam_metadata(source)
            case "modpack":
                return await self._build_modpack_metadata(source)

    async def _build_steam_metadata(self, source: ParsedSourceRef) -> ParsedListItemMetadata:
        app_id = source.source_key.split(":", 1)[1]

        (data, details_tags), positive_percent, poster_url = await asyncio.gather(
            self._fetch_steam_details(app_id),
            self._fetch_steam_reviews_percent(app_id),
            self._fetch_steam_poster(app_id),
        )

        name = data.get("name")
        short_desc = data.get("short_description")
        header_image = data.get("header_image")
        screenshots = [s["path_full"] for s in data.get("screenshots", [])]

        tags = []
        tags.extend([t["description"] for t in details_tags.get("categories", []) if int(t.get("id")) in (9, 20, 49)])
        tags.extend([t["description"] for t in details_tags.get("genres", []) if int(t.get("id")) not in (29, 37, 70)])

        images = [poster_url or header_image, *screenshots]

        return ParsedListItemMetadata(
            name=name,
            source_type="steam",
            source_key=source.source_key,
            normalized_url=source.normalized_url,
            description=short_desc or "Описание недоступно.",
            tags=tags,
            images=images,
            steam_reviews_percent=positive_percent,
            modpack_downloads=None,
        )

    async def _fetch_steam_details(self, app_id: str) -> tuple[dict, dict]:
        details_url = f"https://store.steampowered.com/api/appdetails?appids={app_id}&l=russian"
        try:
            details_resp = await asyncio.to_thread(requests.get, details_url)
            details_json = details_resp.json()
        except (requests.RequestException, ValueError):
            raise InvalidListItemSourceError("Игра Steam не найдена или недоступна.")

        game_payload = details_json.get(str(app_id)) if isinstance(details_json, dict) else None
        if details_resp.status_code != 200 or not game_payload or not game_payload.get("success"):
            raise InvalidListItemSourceError("Игра Steam не найдена или недоступна.")

        data = game_payload.get("data") or {}

        details_url_english = f"https://store.steampowered.com/api/appdetails?appids={app_id}&l=english"
        try:
            details_resp_english = await asyncio.to_thread(requests.get, details_url_english)
            details_json_english = details_resp_english.json() if details_resp_english.status_code == 200 else {}
        except (requests.RequestException, ValueError):
            details_json_english = {}

        english_payload = details_json_english.get(str(app_id)) if isinstance(details_json_english, dict) else None
        if not english_payload or not english_payload.get("success"):
            details_tags = data
        else:
            details_tags = english_payload.get("data") or data

        return data, details_tags

    async def _fetch_steam_reviews_percent(self, app_id: str) -> int | None:
        reviews_url = f"https://store.steampowered.com/appreviews/{app_id}?json=1&filter=summary"
        try:
            reviews_resp = await asyncio.to_thread(requests.get, reviews_url)
            reviews_json = reviews_resp.json()
        except (requests.RequestException, ValueError):
            return None

        summary = reviews_json.get("query_summary", {}) if isinstance(reviews_json, dict) else {}
        total_reviews = summary.get("total_reviews", 0)
        positive_reviews = summary.get("total_positive", 0)

        if total_reviews > 0:
            return round((positive_reviews / total_reviews) * 100)
        return None

    async def _fetch_steam_poster(self, app_id: str) -> str | None:
        payload = {
            "ids": [{"appid": app_id}],
            "context": {
                "country_code": "US"
            },
            "data_request": {
                "include_assets": True
            }
        }

        encoded = quote(json.dumps(payload))
        poster_api_url = f"https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json={encoded}"

        try:
            poster_resp = await asyncio.to_thread(requests.get, poster_api_url)
            if poster_resp.status_code != 200:
                raise InvalidListItemSourceError("Не удалось получить обложку игры Steam.")
            poster_json = poster_resp.json()
        except requests.RequestException:
            raise InvalidListItemSourceError("Не удалось получить обложку игры Steam.")
        except ValueError:
            raise InvalidListItemSourceError("Не удалось получить обложку игры Steam.")

        library_capsule = (
            poster_json
            .get("response", {})
            .get("store_items", [{}])[0]
            .get("assets", {})
            .get("library_capsule")
        )
        if not library_capsule:
            return None

        return f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/{library_capsule}"

    async def _build_modpack_metadata(self, source: ParsedSourceRef) -> ParsedListItemMetadata:
        slug = source.source_key.split(":", 1)[1]

        search_results = await self._fetch_curseforge_search_results(slug)
        mod_stub = self._choose_modpack_by_slug(search_results, slug)
        mod_id = int(mod_stub.get("id")) if mod_stub.get("id") is not None else None
        if not mod_id:
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")

        mod, description_html = await asyncio.gather(
            self._fetch_curseforge_mod(mod_id),
            self._fetch_curseforge_description(mod_id),
        )

        name = str(mod.get("name") or slug.replace("-", " ").title())
        summary = str(mod.get("summary") or "").strip()
        description = summary or self._html_to_text(description_html) or "Описание недоступно."
        tags = self._extract_modpack_categories(mod)
        images = self._extract_modpack_images(mod)
        downloads = int(mod.get("downloadCount") or 0)
        minecraft_version = self._extract_modpack_minecraft_version(mod)

        return ParsedListItemMetadata(
            name=name,
            source_type="modpack",
            source_key=source.source_key,
            normalized_url=source.normalized_url,
            description=description,
            tags=tags,
            images=images,
            steam_reviews_percent=None,
            modpack_downloads=downloads,
            modpack_minecraft_version=minecraft_version,
        )

    async def _fetch_curseforge_search_results(self, slug: str) -> list[dict]:
        params = {
            "gameId": self.CURSEFORGE_GAME_ID,
            "classId": self.CURSEFORGE_MODPACK_CLASS_ID,
            "searchFilter": slug,
            "index": 0,
            "pageSize": 25,
            "sortField": 2,
            "sortOrder": "desc",
        }
        query = urlencode(params)
        payload = await self._curseforge_get_json(f"/mods/search?{query}")
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list) or not data:
            if "-" in slug:
                params["searchFilter"] = slug.replace("-", " ")
                query = urlencode(params)
                payload = await self._curseforge_get_json(f"/mods/search?{query}")
                data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list) or not data:
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")
        return [item for item in data if isinstance(item, dict)]

    async def _fetch_curseforge_mod(self, mod_id: int) -> dict:
        payload = await self._curseforge_get_json(f"/mods/{mod_id}")
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")
        return data

    async def _fetch_curseforge_description(self, mod_id: int) -> str:
        try:
            payload = await self._curseforge_get_json(f"/mods/{mod_id}/description")
        except InvalidListItemSourceError:
            return ""

        data = payload.get("data") if isinstance(payload, dict) else None
        return data if isinstance(data, str) else ""

    async def _curseforge_get_json(self, path: str) -> dict:
        url = f"{self.CURSEFORGE_API_BASE}{path}"
        headers = {
            "x-api-key": self.CURSEFORGE_API_KEY,
            "Accept": "application/json",
            "User-Agent": "FlowSeal-MetadataParser/1.0",
        }

        try:
            response = await asyncio.to_thread(requests.get, url, headers=headers)
            if response.status_code != 200:
                raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")
            payload = response.json()
        except requests.RequestException:
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")
        except ValueError:
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")

        if not isinstance(payload, dict):
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")
        return payload

    def _choose_modpack_by_slug(self, items: list[dict], slug: str) -> dict:
        normalized_slug = slug.strip().lower()
        exact_matches = [
            item
            for item in items
            if str(item.get("slug") or "").strip().lower() == normalized_slug
        ]
        if exact_matches:
            return max(exact_matches, key=lambda item: int(item.get("downloadCount") or 0))

        return max(items, key=lambda item: int(item.get("downloadCount") or 0))

    def _extract_modpack_categories(self, mod: dict) -> list[str]:
        categories = mod.get("categories") or []
        out: list[str] = []
        seen: set[str] = set()

        for category in categories:
            if not isinstance(category, dict):
                continue
            name = str(category.get("name") or "").strip()
            if not name:
                continue
            lowered = name.lower()
            if lowered in seen or lowered == "modpacks":
                continue
            seen.add(lowered)
            out.append(name)

        return out or ["Curseforge", "Modpack"]

    def _extract_modpack_images(self, mod: dict) -> list[str]:
        images: list[str] = []
        seen: set[str] = set()

        logo = mod.get("logo") or {}
        cover_url = str(logo.get("thumbnailUrl") or logo.get("url") or "").strip()
        if cover_url:
            images.append(cover_url)
            seen.add(cover_url)

        screenshots = mod.get("screenshots") or []
        for screenshot in screenshots:
            if not isinstance(screenshot, dict):
                continue
            url = str(screenshot.get("url") or screenshot.get("thumbnailUrl") or "").strip()
            if not url or url in seen:
                continue
            images.append(url)
            seen.add(url)

        return images

    def _extract_modpack_minecraft_version(self, mod: dict) -> str | None:
        latest_files = mod.get("latestFiles") or []
        if isinstance(latest_files, list) and latest_files:
            sorted_files = sorted(
                [entry for entry in latest_files if isinstance(entry, dict)],
                key=lambda entry: (
                    str(entry.get("fileDate") or ""),
                    int(entry.get("id") or 0),
                ),
                reverse=True,
            )
            for file_entry in sorted_files:
                for version in file_entry.get("gameVersions") or []:
                    if isinstance(version, str) and re.fullmatch(r"\d+\.\d+(?:\.\d+)?", version):
                        return version

        latest_indexes = mod.get("latestFilesIndexes") or []
        if isinstance(latest_indexes, list) and latest_indexes:
            sorted_indexes = sorted(
                [entry for entry in latest_indexes if isinstance(entry, dict)],
                key=lambda entry: (
                    str(entry.get("fileDate") or ""),
                    int(entry.get("fileId") or 0),
                ),
                reverse=True,
            )
            for index_entry in sorted_indexes:
                version = index_entry.get("gameVersion")
                if isinstance(version, str) and re.fullmatch(r"\d+\.\d+(?:\.\d+)?", version):
                    return version

        return None

    def _html_to_text(self, value: str) -> str:
        if not value:
            return ""

        text = re.sub(r"<[^>]+>", " ", value)
        text = html.unescape(text)
        text = re.sub(r"\s+", " ", text).strip()
        return text
