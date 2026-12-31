import html
import re
from contextlib import nullcontext
from dataclasses import dataclass
from urllib.parse import quote, unquote, urlparse

import httpx

from modules.search import curseforge, ftb, modrinth, steam
from modules.search.client import create_client
from modules.search.models import Card
from modules.search.packs_common import ftb_url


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
    background_img: str | None = None
    steam_reviews_percent: int | None = None
    modpack_downloads: int | None = None
    modpack_minecraft_version: str | None = None


class ListItemMetadataParser:
    def __init__(self, client: httpx.AsyncClient | None = None):
        self.client = client

    def resolve_source(self, url: str) -> ParsedSourceRef:
        try:
            parsed = urlparse(url.strip())
            host = (parsed.hostname or "").lower().removeprefix("www.")
        except ValueError as exc:
            raise InvalidListItemSourceError("Ссылка некорректна.") from exc
        path = parsed.path.rstrip("/")

        if host == "store.steampowered.com":
            match = re.match(r"^/app/([0-9]{1,12})(?:/|$)", path)
            if not match:
                raise InvalidListItemSourceError("Ссылка Steam некорректна.")
            app_id = int(match[1])
            return ParsedSourceRef("steam", f"steam:{app_id}", f"https://store.steampowered.com/app/{app_id}")

        if host == "curseforge.com":
            match = re.match(r"^/minecraft/modpacks/([^/?#\x00-\x20]{1,256})(?:/|$)", path)
            if not match or match[1] in (".", ".."):
                raise InvalidListItemSourceError("Ссылка на сборку CurseForge некорректна.")
            slug = match[1].lower()
            return ParsedSourceRef(
                "modpack", f"modpack:{slug}", f"https://www.curseforge.com/minecraft/modpacks/{slug}",
            )

        if host == "modrinth.com":
            match = re.match(r"^/modpack/([^/]+)(?:/|$)", path)
            project = unquote(match[1]) if match else ""
            if not re.fullmatch(r"""[\w!@$()`.+,"'-]{3,64}""", project):
                raise InvalidListItemSourceError("Ссылка на сборку Modrinth некорректна.")
            return ParsedSourceRef(
                "modpack", f"modrinth:{project}", f"https://modrinth.com/modpack/{quote(project)}",
            )

        if host == "feed-the-beast.com":
            match = re.match(r"^/modpacks/([0-9]{1,12})(?:[-/]|$)", path)
            if not match:
                raise InvalidListItemSourceError("Ссылка на сборку FTB некорректна.")
            pack = int(match[1])
            return ParsedSourceRef("modpack", f"ftb:{pack}", ftb_url({"id": pack}))

        raise InvalidListItemSourceError("Поддерживаются ссылки на Steam, CurseForge, Modrinth и FTB.")

    async def parse(self, url: str) -> ParsedListItemMetadata:
        source = self.resolve_source(url)
        provider, key = source.source_key.split(":", 1)
        try:
            async with (nullcontext(self.client) if self.client else create_client()) as client:
                if provider == "steam":
                    card = await steam.lookup(client, int(key))
                elif provider == "modrinth":
                    card = await self._modrinth(client, key)
                elif provider == "ftb":
                    card = await self._ftb(client, int(key))
                else:
                    card = await self._curseforge(client, key)
        except (httpx.HTTPError, ValueError, TypeError, KeyError) as exc:
            raise InvalidListItemSourceError("Источник временно недоступен.") from exc

        if not card:
            raise InvalidListItemSourceError("Игра или сборка не найдена.")
        canonical = self.resolve_source(card.url)
        return ParsedListItemMetadata(
            name=card.name,
            source_type=canonical.source_type,
            source_key=canonical.source_key,
            normalized_url=canonical.normalized_url,
            description=card.description or "Описание недоступно.",
            tags=card.tags,
            images=card.images,
            background_img=card.background_img,
            steam_reviews_percent=card.steam_reviews_percent,
            modpack_downloads=card.modpack_downloads,
            modpack_minecraft_version=card.modpack_minecraft_version,
        )

    @staticmethod
    async def _modrinth(client: httpx.AsyncClient, project: str) -> Card | None:
        data = await modrinth.request(client, f"/project/{quote(project, safe='')}")
        if data.get("project_type") != "modpack":
            return None

        gallery = sorted(data.get("gallery") or [], key=lambda image: image.get("ordering", 0))
        images = [data.get("raw_icon_url") or data.get("icon_url"), *(
            image.get("raw_url") or image.get("url") for image in gallery
        )]
        categories = (data.get("categories") or []) + (data.get("additional_categories") or [])
        versions = [v for v in data.get("game_versions") or [] if re.fullmatch(r"\d+(?:\.\d+)+", v)]
        newest = max(versions, key=lambda version: tuple(map(int, version.split("."))), default=None)
        return Card(
            provider="modrinth",
            url=f"https://modrinth.com/modpack/{data['id']}",
            name=data["title"],
            description=data.get("description") or "",
            tags=[tag.replace("-", " ").capitalize() for tag in dict.fromkeys(categories)],
            images=list(dict.fromkeys(image for image in images if image)),
            modpack_downloads=data.get("downloads"),
            modpack_minecraft_version=newest,
        )

    @staticmethod
    async def _ftb(client: httpx.AsyncClient, pack_id: int) -> Card | None:
        data = await ftb.get(client, pack_id)
        if data.get("id") != pack_id or data.get("private"):
            return None
        return ftb.card(data)

    @staticmethod
    async def _curseforge(client: httpx.AsyncClient, slug: str) -> Card | None:
        payload = await curseforge.request(client, "/mods/search", classId=4471, gameId=432, slug=slug)
        for project in payload.get("data") or []:
            if project.get("slug", "").lower() != slug:
                continue
            card = curseforge.card(project)
            if not project.get("summary"):
                try:
                    detail = await curseforge.request(client, f"/mods/{int(project['id'])}/description")
                    value = detail.get("data") or ""
                    card.description = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", value)).split())
                except (httpx.HTTPError, ValueError):
                    pass
            return card
        return None
