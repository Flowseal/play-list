from __future__ import annotations

import asyncio
import logging
from itertools import zip_longest
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from . import packs, steam
from .models import Batch, Card, Option, SearchQuery

router = APIRouter(prefix="/search", tags=["search"])
log = logging.getLogger(__name__)
PACKS = ("curseforge", "modrinth", "ftb")
Sources = Literal["curseforge", "modrinth", "ftb", "steam"]
Offset = (
    Annotated[int, Field(ge=0, le=10_000_000)]
    | Annotated[str, Field(max_length=17, pattern=r"^[0-9]{1,8}:[0-9]{1,8}$")]
)


class SearchRequest(BaseModel):
    query: SearchQuery
    offsets: dict[Sources, Offset] | None = None


class SearchPage(BaseModel):
    items: list[Card]
    offsets: dict[Sources, Offset]
    failed: dict[Sources, Offset]
    warnings: list[str]
    boundaries: dict[Sources, int | str] = Field(default_factory=dict)


async def collect(request: Request, payload: SearchRequest) -> SearchPage:
    query = payload.query
    client = request.app.state.search_client
    sources = ["steam"] if query.catalog == "steam" else list(dict.fromkeys(query.providers or PACKS))
    offsets = payload.offsets if payload.offsets is not None else dict.fromkeys(sources, 0)
    if any(
        key not in sources or (isinstance(value, str) and (key != "steam" or query.sort == "online"))
        for key, value in offsets.items()
    ):
        raise HTTPException(422, "Позиция поиска не соответствует выбранным источникам")
    size = 12 // max(1, len(offsets))

    async def get_batch(source: str, offset: Offset) -> Batch | None:
        try:
            async with asyncio.timeout(22):
                if source == "steam":
                    return await steam.search(client, query, offset, size)
                return await packs.search(client, query, source, offset, size)
        except Exception as error:
            log.warning("Search failed for %s (%s)", source, type(error).__name__)
            return None

    batches = await asyncio.gather(*(get_batch(key, offset) for key, offset in offsets.items()))
    page = SearchPage(items=[], offsets={}, failed={}, warnings=[])
    rows = []
    for (name, offset), batch in zip(offsets.items(), batches):
        if batch is None:
            page.failed[name] = offset
            continue
        if batch.next_offset is not None:
            page.offsets[name] = batch.next_offset
            if batch.boundary is not None:
                page.boundaries[name] = batch.boundary
        page.warnings.extend(batch.warnings)
        rows.append(batch.items)

    seen = set()
    for row in zip_longest(*rows):
        for card in row:
            if card and card.url not in seen:
                page.items.append(card)
                seen.add(card.url)
    page.warnings = list(dict.fromkeys(page.warnings))
    return page


@router.post("")
async def search(request: Request, payload: SearchRequest) -> SearchPage:
    task = asyncio.create_task(collect(request, payload))
    try:
        # Aborting a fetch in the browser alone doesn't stop ASGI or its HTTP calls.
        while not task.done():
            await asyncio.wait({task}, timeout=0.25)
            if not task.done() and await request.is_disconnected():
                raise HTTPException(499, "Поиск отменён")
        return task.result()
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@router.get("/options")
async def options(
    request: Request,
    kind: Literal["mod", "tag", "facets"],
    q: str = Query(default="", max_length=100),
) -> list[Option]:
    client = request.app.state.search_client
    try:
        async with asyncio.timeout(14):
            if kind == "tag":
                return await steam.suggestions(client, q.strip())
            if kind == "mod":
                if len(q.strip()) < 2:
                    return []
                return await packs.suggestions(client, q.strip())
            return await packs.facets(client)
    except Exception as error:
        log.warning("Options failed for %s (%s)", kind, type(error).__name__)
        raise HTTPException(503, "Не удалось получить варианты фильтра") from error
