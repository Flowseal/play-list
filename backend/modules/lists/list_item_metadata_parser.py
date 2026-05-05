import re
import tls_client
from dataclasses import dataclass
from urllib.parse import urlparse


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


class ListItemMetadataParser:
    STEAM_PREFIX = "https://store.steampowered.com/app/"
    MODPACK_PREFIX = "https://www.curseforge.com/minecraft/modpacks/"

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
        if source.source_type == "steam":
            return self._build_steam_metadata(source)
        return self._build_modpack_metadata(source)

    def _build_steam_metadata(self, source: ParsedSourceRef) -> ParsedListItemMetadata:
        app_id = source.source_key.split(":", 1)[1]

        requests = tls_client.Session(client_identifier="okhttp4_android_13")
        details_url = f"https://store.steampowered.com/api/appdetails?appids={app_id}&l=russian"
        details_resp = requests.get(details_url)
        details_json = details_resp.json()

        game_payload = details_json.get(str(app_id)) if isinstance(details_json, dict) else None
        if details_resp.status_code != 200 or not game_payload or not game_payload.get("success"):
            raise InvalidListItemSourceError("Игра Steam не найдена или недоступна.")

        data = game_payload.get("data") or {}

        name = data.get("name")
        short_desc = data.get("short_description")
        header_image = data.get("header_image")

        screenshots = [s["path_full"] for s in data.get("screenshots", [])]

        reviews_url = f"https://store.steampowered.com/appreviews/{app_id}?json=1&filter=summary"
        reviews_resp = requests.get(reviews_url)
        reviews_json = reviews_resp.json()

        summary = reviews_json.get("query_summary", {})
        total_reviews = summary.get("total_reviews", 0)
        positive_reviews = summary.get("total_positive", 0)

        if total_reviews > 0:
            positive_percent = round((positive_reviews / total_reviews) * 100)
        else:
            positive_percent = None

        details_url_english = f"https://store.steampowered.com/api/appdetails?appids={app_id}&l=english"
        details_resp_english = requests.get(details_url_english)
        details_json_english = details_resp_english.json() if details_resp_english.status_code == 200 else {}

        english_payload = details_json_english.get(str(app_id)) if isinstance(details_json_english, dict) else None
        if not english_payload or not english_payload.get("success"):
            details_tags = data
        else:
            details_tags = english_payload.get("data") or data

        tags = []
        tags.extend([t["description"] for t in details_tags.get("categories", []) if int(t.get("id")) in (9, 20, 49)])
        tags.extend([t["description"] for t in details_tags.get("genres", []) if int(t.get("id")) not in (29, 37, 70)])

        images = [image for image in [header_image, *screenshots] if image]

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

    def _build_modpack_metadata(self, source: ParsedSourceRef) -> ParsedListItemMetadata:
        requests = tls_client.Session(client_identifier="okhttp4_android_13")
        response = requests.get(source.normalized_url)
        if response.status_code != 200:
            raise InvalidListItemSourceError("Модпак Curseforge не найден или недоступен.")

        slug = source.source_key.split(":", 1)[1]
        return ParsedListItemMetadata(
            name=slug.replace("-", " ").title(),
            source_type="modpack",
            source_key=source.source_key,
            normalized_url=source.normalized_url,
            description="Curseforge modpack. Детальный парсинг будет добавлен позже.",
            tags=["Curseforge", "Modpack"],
            images=[],
            steam_reviews_percent=None,
            modpack_downloads=0,
        )
