from datetime import datetime, timezone

from models.lists import ListItemMetadata


class ListItemMetadataRepository:
    async def get_by_source_key(self, source_key: str) -> ListItemMetadata | None:
        return await ListItemMetadata.find_one({"item_id": source_key})

    async def get_by_item_id(self, item_id: str) -> ListItemMetadata | None:
        return await self.get_by_source_key(item_id)

    async def upsert_metadata(
        self,
        source_key: str,
        normalized_url: str,
        name: str,
        source_type: str,
        description: str,
        tags: list[str],
        images: list[str],
        background_img: str | None,
        steam_reviews_percent: int | None,
        modpack_downloads: int | None,
        modpack_minecraft_version: str | None,
        parsed_at: datetime | None = None,
    ) -> ListItemMetadata:
        now = parsed_at or datetime.now(timezone.utc)
        metadata = await self.get_by_source_key(source_key)

        if metadata:
            metadata.item_id = source_key
            metadata.normalized_url = normalized_url
            metadata.source_type = source_type
            metadata.name = name
            metadata.description = description
            metadata.tags = tags
            metadata.images = images
            metadata.background_img = background_img
            metadata.steam_reviews_percent = steam_reviews_percent
            metadata.modpack_downloads = modpack_downloads
            metadata.modpack_minecraft_version = modpack_minecraft_version
            metadata.last_parsed_at = now
            metadata.updated_at = now
            await metadata.save()
            return metadata

        metadata = ListItemMetadata(
            item_id=source_key,
            normalized_url=normalized_url,
            name=name,
            source_type=source_type,
            description=description,
            tags=tags,
            images=images,
            background_img=background_img,
            steam_reviews_percent=steam_reviews_percent,
            modpack_downloads=modpack_downloads,
            modpack_minecraft_version=modpack_minecraft_version,
            last_parsed_at=now,
            updated_at=now,
        )
        await metadata.insert()
        return metadata

    async def list_stale_source_keys(self, stale_before: datetime, limit: int = 2000) -> list[str]:
        stale_metadata = await ListItemMetadata.find(
            {"last_parsed_at": {"$lte": stale_before}}
        ).limit(limit).to_list()
        return [metadata.item_id for metadata in stale_metadata if metadata.item_id]

    async def delete_by_item_ids(self, item_ids: list[str]) -> None:
        if not item_ids:
            return
        collection = ListItemMetadata.get_pymongo_collection()
        await collection.delete_many({"item_id": {"$in": item_ids}})

    async def delete_by_item_id(self, item_id: str) -> None:
        collection = ListItemMetadata.get_pymongo_collection()
        await collection.delete_one({"item_id": item_id})
