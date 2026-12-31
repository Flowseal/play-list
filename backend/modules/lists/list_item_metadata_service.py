from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from models.lists import ListItem, ListItemMetadataResponse
from repositories.list_item_metadata_repository import ListItemMetadataRepository
from .list_item_metadata_parser import (
    InvalidListItemSourceError,
    ListItemMetadataParser,
    ParsedSourceRef,
)
from .list_item_metadata_reparse_queue import get_list_item_metadata_reparse_queue


def _request_parser(request: Request) -> ListItemMetadataParser:
    return ListItemMetadataParser(getattr(request.app.state, "search_client", None))


class ListItemMetadataService:
    def __init__(
        self,
        metadata_repository: ListItemMetadataRepository = Depends(),
        parser: ListItemMetadataParser = Depends(_request_parser),
    ):
        self.metadata_repository = metadata_repository
        self.parser = parser

    async def get_item_metadata(self, item: ListItem) -> ListItemMetadataResponse:
        try:
            source = self.parser.resolve_source(item.url)
        except InvalidListItemSourceError:
            return ListItemMetadataResponse(
                source_type="other",
                name=self._fallback_name(item.url),
                description="Источник не поддерживается.",
                tags=["Unknown"],
                images=[],
                background_img=None,
                steam_reviews_percent=None,
                modpack_downloads=None,
                modpack_minecraft_version=None,
                last_parsed_at=datetime.now(timezone.utc),
            )

        metadata = await self._get_or_create_metadata(source)
        if metadata is None:
            return ListItemMetadataResponse(
                source_type=source.source_type,
                name=self._fallback_name(source.normalized_url),
                description="Метаданные временно недоступны.",
                tags=["Unknown"],
                images=[],
                background_img=None,
                steam_reviews_percent=None,
                modpack_downloads=None,
                modpack_minecraft_version=None,
                last_parsed_at=datetime.now(timezone.utc),
            )

        if self._is_stale(metadata.last_parsed_at):
            await self.request_reparse(source.source_key)

        return self._to_response(metadata, source.normalized_url)

    async def ensure_metadata_for_url(self, url: str) -> ParsedSourceRef:
        source = self.resolve_source(url)
        metadata = await self._get_or_create_metadata(source)
        if metadata is None:
            raise HTTPException(status_code=400, detail="Источник не найден или недоступен.")

        if self._is_stale(metadata.last_parsed_at):
            await self.request_reparse(metadata.item_id)

        if source.source_key != metadata.item_id and metadata.normalized_url:
            return self.resolve_source(metadata.normalized_url)
        return source

    def resolve_source(self, url: str) -> ParsedSourceRef:
        try:
            return self.parser.resolve_source(url)
        except InvalidListItemSourceError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    async def request_reparse(self, source_key: str) -> None:
        await get_list_item_metadata_reparse_queue().enqueue(source_key)

    async def _get_or_create_metadata(self, source: ParsedSourceRef):
        metadata = await self.metadata_repository.get_by_source_key(source.source_key)
        if metadata is not None:
            if not metadata.normalized_url:
                metadata.normalized_url = source.normalized_url
                await metadata.save()
            return metadata

        try:
            parsed = await self.parser.parse(source.normalized_url)
        except InvalidListItemSourceError:
            return None

        return await self.metadata_repository.upsert_metadata(
            source_key=parsed.source_key,
            normalized_url=parsed.normalized_url,
            name=parsed.name,
            source_type=parsed.source_type,
            description=parsed.description,
            tags=parsed.tags,
            images=parsed.images,
            background_img=parsed.background_img,
            steam_reviews_percent=parsed.steam_reviews_percent,
            modpack_downloads=parsed.modpack_downloads,
            modpack_minecraft_version=parsed.modpack_minecraft_version,
        )

    def _to_response(self, metadata, fallback_url: str) -> ListItemMetadataResponse:
        return ListItemMetadataResponse(
            source_type=metadata.source_type,
            name=metadata.name or self._fallback_name(fallback_url),
            description=metadata.description,
            tags=metadata.tags,
            images=metadata.images,
            background_img=metadata.background_img,
            steam_reviews_percent=metadata.steam_reviews_percent,
            modpack_downloads=metadata.modpack_downloads,
            modpack_minecraft_version=metadata.modpack_minecraft_version,
            last_parsed_at=self._normalize_utc(metadata.last_parsed_at),
        )

    def _is_stale(self, last_parsed_at: datetime) -> bool:
        normalized_last_parsed_at = self._normalize_utc(last_parsed_at)
        return normalized_last_parsed_at <= datetime.now(timezone.utc) - timedelta(days=1)

    def _normalize_utc(self, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    def _fallback_name(self, url: str) -> str:
        slug = url.rstrip("/").split("/")[-1]
        if not slug:
            return "Unknown"
        return slug.replace("-", " ").replace("_", " ").strip().title() or "Unknown"
