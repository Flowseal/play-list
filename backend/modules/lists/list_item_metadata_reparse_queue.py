import asyncio
from datetime import datetime, timedelta, timezone

from repositories.list_item_metadata_repository import ListItemMetadataRepository
from settings import settings
from .list_item_metadata_parser import ListItemMetadataParser


class ListItemMetadataReparseQueue:
    def __init__(self):
        self.metadata_repository = ListItemMetadataRepository()
        self.parser = ListItemMetadataParser()
        self.delay_seconds = max(1, settings.list_item_metadata_reparse_delay_seconds)
        self.scan_interval_seconds = max(60, settings.list_item_metadata_reparse_interval_seconds)

        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._queued_source_keys: set[str] = set()
        self._worker_task: asyncio.Task[None] | None = None
        self._scheduler_task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        if self._worker_task and not self._worker_task.done():
            return

        self._worker_task = asyncio.create_task(self._worker_loop())
        self._scheduler_task = asyncio.create_task(self._daily_scheduler_loop())

    async def stop(self) -> None:
        tasks = [task for task in [self._worker_task, self._scheduler_task] if task is not None]
        for task in tasks:
            task.cancel()

        for task in tasks:
            try:
                await task
            except asyncio.CancelledError:
                pass

        self._worker_task = None
        self._scheduler_task = None
        self._queued_source_keys.clear()

    async def enqueue(self, source_key: str) -> None:
        if source_key in self._queued_source_keys:
            return
        self._queued_source_keys.add(source_key)
        await self._queue.put(source_key)

    async def enqueue_many(self, source_keys: list[str]) -> None:
        for source_key in source_keys:
            await self.enqueue(source_key)

    async def _worker_loop(self) -> None:
        while True:
            source_key = await self._queue.get()

            try:
                metadata = await self.metadata_repository.get_by_source_key(source_key)
                if metadata is not None and metadata.normalized_url:
                    parsed = await self.parser.parse(metadata.normalized_url)
                    await self.metadata_repository.upsert_metadata(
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
            except Exception:
                pass
            finally:
                self._queue.task_done()
                self._queued_source_keys.discard(source_key)

            await asyncio.sleep(self.delay_seconds)

    async def _daily_scheduler_loop(self) -> None:
        while True:
            stale_before = datetime.now(timezone.utc) - timedelta(days=1)
            stale_source_keys = await self.metadata_repository.list_stale_source_keys(
                stale_before=stale_before,
                limit=10000,
            )
            if stale_source_keys:
                await self.enqueue_many(stale_source_keys)
            await asyncio.sleep(self.scan_interval_seconds)


_reparse_queue: ListItemMetadataReparseQueue | None = None


def get_list_item_metadata_reparse_queue() -> ListItemMetadataReparseQueue:
    global _reparse_queue
    if _reparse_queue is None:
        _reparse_queue = ListItemMetadataReparseQueue()
    return _reparse_queue
