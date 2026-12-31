import re
from datetime import datetime, timezone

from beanie import PydanticObjectId
from bson.regex import Regex

from models.lists import (
    ItemVote,
    ListInviteLink,
    ListItem,
    ListItemVoteType,
    ListItemsQuery,
    ListSummaryResponse,
    SourceType,
    ListMember,
    ListView,
    UserList,
)


SOURCE_PATTERNS = {
    "steam": r"^https://store\.steampowered\.com/app/(\d+)",
    "modpack": r"^https://www\.curseforge\.com/minecraft/modpacks/([^/?#]+)",
    "modrinth": r"^https://modrinth\.com/modpack/([^/?#]+)",
    "ftb": r"^https://www\.feed-the-beast\.com/modpacks/(\d+)",
}


def _source_stage() -> dict:
    return {"$set": {"source": {"$switch": {
        "branches": [
            {"case": {"$regexMatch": {"input": "$url", "regex": pattern}},
             "then": "steam" if provider == "steam" else "modpack"}
            for provider, pattern in SOURCE_PATTERNS.items()
        ],
        "default": "other",
    }}}}


def _source_key_stage() -> dict:
    # Older list items only store the URL. Modrinth project IDs are case-sensitive.
    branches = []
    for provider, pattern in SOURCE_PATTERNS.items():
        match = {"input": "$url", "regex": pattern}
        identifier = {"$first": "$$ref.captures"}
        branches.append({
            "case": {"$regexMatch": match},
            "then": {"$let": {
                "vars": {"ref": {"$regexFind": match}},
                "in": {"$concat": [
                    provider + ":", {"$toLower": identifier} if provider == "modpack" else identifier,
                ]},
            }},
        })
    return {"$set": {"source_key": {"$ifNull": [
        "$source_key", {"$switch": {"branches": branches, "default": None}},
    ]}}}


def _item_pipeline(list_id: str, source: SourceType | None, with_metadata: bool) -> list:
    pipeline = [{"$match": {"list_id": list_id}}]
    if source:
        pipeline.append(_source_stage())
        pipeline.append({"$match": {"source": source}})
    if with_metadata:
        pipeline.extend([
            _source_key_stage(),
            {"$lookup": {
                "from": "list_item_metadata",
                "localField": "source_key",
                "foreignField": "item_id",
                "pipeline": [{"$project": {
                    "tags": 1, "steam_reviews_percent": 1, "modpack_downloads": 1,
                }}],
                "as": "metadata",
            }},
            {"$set": {"metadata": {"$first": "$metadata"}}},
            {"$set": {"tags": {"$map": {
                "input": {"$ifNull": ["$metadata.tags", []]},
                "in": {"$trim": {"input": "$$this"}},
            }}}},
        ])
    return pipeline


class ListRepository:
    async def create_list(self, owner_id: str, name: str, is_public: bool) -> UserList:
        user_list = UserList(name=name, owner_id=owner_id, is_public=is_public)
        await user_list.insert()
        return user_list

    async def get_list_by_id(self, list_id: str) -> UserList | None:
        return await UserList.get(list_id)

    async def get_owned_lists(self, owner_id: str) -> list[UserList]:
        return await UserList.find(UserList.owner_id == owner_id).to_list()

    async def get_lists_by_ids(self, list_ids: list[str]) -> list[UserList]:
        if not list_ids:
            return []
        ids = [PydanticObjectId(list_id) for list_id in set(list_ids)]
        return await UserList.find({"_id": {"$in": ids}}).to_list()

    async def update_list(
        self,
        user_list: UserList,
        name: str | None,
        is_public: bool | None,
    ) -> UserList:
        if name is not None:
            user_list.name = name
        if is_public is not None:
            user_list.is_public = is_public
        user_list.updated_at = datetime.now(timezone.utc)
        await user_list.save()
        return user_list

    async def delete_list(self, user_list: UserList) -> None:
        list_id = str(user_list.id)
        items = await self.list_items(list_id)
        item_ids = [str(item.id) for item in items]

        if item_ids:
            item_vote_collection = ItemVote.get_pymongo_collection()
            await item_vote_collection.delete_many({"item_id": {"$in": item_ids}})

        list_item_collection = ListItem.get_pymongo_collection()
        list_member_collection = ListMember.get_pymongo_collection()
        list_invite_collection = ListInviteLink.get_pymongo_collection()

        await list_item_collection.delete_many({"list_id": list_id})
        await list_member_collection.delete_many({"list_id": list_id})
        await list_invite_collection.delete_many({"list_id": list_id})
        await ListView.find(ListView.list_id == list_id).delete()
        await user_list.delete()

    async def get_summary(
        self, user_list: UserList, viewer_id: str | None, can_add: bool, can_remove: bool,
    ) -> ListSummaryResponse:
        return (await self.get_summaries([(user_list, can_add, can_remove)], viewer_id))[0]

    async def get_summaries(
        self, lists: list[tuple[UserList, bool, bool]], viewer_id: str | None,
    ) -> list[ListSummaryResponse]:
        if not lists:
            return []
        counts = {
            str(user_list.id): {"steam": 0, "modpack": 0, "other": 0}
            for user_list, _, _ in lists
        }
        cursor = await ListItem.get_pymongo_collection().aggregate([
            {"$match": {"list_id": {"$in": list(counts)}}},
            _source_stage(),
            {"$group": {
                "_id": {"list_id": "$list_id", "source": "$source"},
                "count": {"$sum": 1},
            }},
        ])
        async for row in cursor:
            key = row["_id"]
            counts[key["list_id"]][key["source"]] = row["count"]
        # Fetch the viewer's markers in one query, then count only newer items.
        # A deleted item never needs to be looked up to interpret its marker.
        markers = {}
        new_counts = {}
        if viewer_id:
            views = ListView.get_pymongo_collection().find(
                {"user_id": viewer_id, "list_id": {"$in": list(counts)}},
            )
            markers = {view["list_id"]: view["last_seen_item_id"] async for view in views}
        if markers:
            newer = await ListItem.get_pymongo_collection().aggregate([
                {"$match": {"added_by_user_id": {"$ne": viewer_id}, "$or": [
                    {"list_id": list_id, "_id": {"$gt": marker}}
                    for list_id, marker in markers.items()
                ]}},
                {"$group": {"_id": "$list_id", "count": {"$sum": 1}}},
            ])
            new_counts = {row["_id"]: row["count"] async for row in newer}

        summaries = []
        for user_list, can_add, can_remove in lists:
            list_id = str(user_list.id)
            marker = markers.get(list_id)
            summaries.append(ListSummaryResponse(
                id=list_id,
                name=user_list.name,
                owner_id=user_list.owner_id,
                is_public=user_list.is_public,
                created_at=user_list.created_at,
                updated_at=user_list.updated_at,
                items_count=sum(counts[list_id].values()),
                last_seen_item_id=str(marker) if marker is not None else None,
                new_items_count=new_counts.get(list_id, 0),
                source_counts=counts[list_id],
                can_add=can_add,
                can_remove=can_remove,
            ))
        return summaries

    async def get_member(self, list_id: str, user_id: str) -> ListMember | None:
        return await ListMember.find_one(
            ListMember.list_id == list_id,
            ListMember.user_id == user_id,
        )

    async def get_user_memberships(self, user_id: str) -> list[ListMember]:
        return await ListMember.find(ListMember.user_id == user_id).to_list()

    async def upsert_member(
        self,
        list_id: str,
        user_id: str,
        can_add: bool,
        can_remove: bool,
    ) -> ListMember:
        member = await self.get_member(list_id=list_id, user_id=user_id)
        if member:
            member.can_add = can_add
            member.can_remove = can_remove
            await member.save()
            return member

        member = ListMember(
            list_id=list_id,
            user_id=user_id,
            can_add=can_add,
            can_remove=can_remove,
        )
        await member.insert()
        return member

    async def list_members(self, list_id: str) -> list[ListMember]:
        return await ListMember.find(ListMember.list_id == list_id).to_list()

    async def delete_member(self, list_id: str, user_id: str) -> bool:
        member = await self.get_member(list_id=list_id, user_id=user_id)
        if not member:
            return False
        await member.delete()
        return True

    async def lists_containing(self, list_ids: list[str], urls: list[str]) -> dict[str, list[str]]:
        if not list_ids or not urls:
            return {}
        legacy = [Regex("^" + re.escape(url) + "[/?#]") for url in urls]
        cursor = await ListItem.get_pymongo_collection().aggregate([
            {"$match": {"list_id": {"$in": list_ids}, "url": {"$in": [*urls, *legacy]}}},
            _source_key_stage(),
            {"$group": {"_id": "$source_key", "lists": {"$addToSet": "$list_id"}}},
        ])
        return {row["_id"]: row["lists"] async for row in cursor}

    async def create_item(self, list_id: str, url: str, source_key: str, added_by_user_id: str) -> ListItem:
        item = ListItem(list_id=list_id, url=url, source_key=source_key, added_by_user_id=added_by_user_id)
        await item.insert()
        await self.touch_list(list_id)
        return item

    async def get_item_by_id(self, item_id: str) -> ListItem | None:
        return await ListItem.get(item_id)

    async def list_items(self, list_id: str) -> list[ListItem]:
        return await ListItem.find(ListItem.list_id == list_id).to_list()

    async def mark_viewed(
        self, list_id: str, user_id: str, item_id: PydanticObjectId | None,
    ) -> None:
        # The zero ObjectId lets the first addition to a visited empty list count.
        # $max keeps an older tab or page from moving the marker backwards.
        await ListView.get_pymongo_collection().update_one(
            {"user_id": user_id, "list_id": list_id},
            {"$max": {"last_seen_item_id": item_id or PydanticObjectId("0" * 24)}},
            upsert=True,
        )

    async def get_item_tags(self, list_id: str, source: SourceType | None) -> list[str]:
        pipeline = _item_pipeline(list_id, source, with_metadata=True)
        pipeline.extend([
            {"$unwind": "$tags"},
            {"$match": {"tags": {"$ne": ""}}},
            {"$group": {"_id": "$tags"}},
            {"$sort": {"_id": 1}},
        ])
        cursor = await ListItem.get_pymongo_collection().aggregate(pipeline)
        tags = {}
        async for row in cursor:
            tag = row["_id"]
            tags.setdefault(tag.casefold(), tag)
        return sorted(tags.values(), key=str.casefold)

    async def get_item_page(
        self, list_id: str, query: ListItemsQuery,
    ) -> tuple[list[ListItem], int]:
        collection = ListItem.get_pymongo_collection()
        offset = (query.page - 1) * query.page_size
        order = {"created_at": -1, "_id": -1}
        has_tags = bool(query.player or query.genre)

        # The default view only reads an indexed page, without joining votes or metadata.
        if not query.source and not has_tags and query.sort == "date_added":
            match = {"list_id": list_id}
            total = await collection.count_documents(match)
            cursor = collection.find(match).sort(order).skip(offset).limit(query.page_size)
            return [ListItem.model_validate(row) async for row in cursor], total

        pipeline = _item_pipeline(list_id, query.source, has_tags or query.sort == "rating")
        for tags, mode in [(query.player, query.player_mode), (query.genre, query.genre_mode)]:
            if tags:
                operator = "$all" if mode == "and" else "$in"
                # Keep the default collation for indexed list_id / metadata lookups.
                patterns = [re.compile(f"^{re.escape(tag.strip())}$", re.I) for tag in tags]
                pipeline.append({"$match": {"tags": {operator: patterns}}})

        page = []
        if query.sort == "likes":
            page.extend([
                {"$set": {"item_id": {"$toString": "$_id"}}},
                {"$lookup": {
                    "from": "item_votes", "localField": "item_id", "foreignField": "item_id",
                    "pipeline": [{"$match": {"vote_type": "like"}}, {"$count": "n"}],
                    "as": "likes",
                }},
                {"$set": {"likes": {"$ifNull": [{"$first": "$likes.n"}, 0]}}},
            ])
            order = {"likes": -1, **order}
        elif query.sort == "rating":
            page.append({"$set": {"rating": {"$ifNull": [
                "$metadata.steam_reviews_percent", "$metadata.modpack_downloads", 0,
            ]}}})
            order = {"rating": -1, **order}
        page.extend([
            {"$sort": order}, {"$skip": offset}, {"$limit": query.page_size},
            {"$project": {"list_id": 1, "url": 1, "added_by_user_id": 1, "created_at": 1}},
        ])
        pipeline.append({"$facet": {"items": page, "total": [{"$count": "n"}]}})
        cursor = await collection.aggregate(pipeline)
        result = await cursor.next()
        total = result["total"][0]["n"] if result["total"] else 0
        return [ListItem.model_validate(row) for row in result["items"]], total

    async def delete_item(self, item: ListItem) -> None:
        await self.touch_list(item.list_id)
        await item.delete()

    async def touch_list(self, list_id: str) -> None:
        user_list = await self.get_list_by_id(list_id)
        if not user_list:
            return
        user_list.updated_at = datetime.now(timezone.utc)
        await user_list.save()

    async def create_invite(
        self,
        list_id: str,
        token: str,
        created_by_user_id: str,
        can_add: bool,
        can_remove: bool,
    ) -> ListInviteLink:
        invite = ListInviteLink(
            list_id=list_id,
            token=token,
            created_by_user_id=created_by_user_id,
            can_add=can_add,
            can_remove=can_remove,
        )
        await invite.insert()
        return invite

    async def get_active_invite_by_token(self, token: str) -> ListInviteLink | None:
        return await ListInviteLink.find_one(
            ListInviteLink.token == token,
            {"is_active": True},
        )

    async def list_invites(self, list_id: str) -> list[ListInviteLink]:
        return await ListInviteLink.find(ListInviteLink.list_id == list_id).to_list()

    async def get_invite_by_id(self, invite_id: str) -> ListInviteLink | None:
        return await ListInviteLink.get(invite_id)

    async def deactivate_invite(self, invite: ListInviteLink) -> ListInviteLink:
        invite.is_active = False
        invite.revoked_at = datetime.now(timezone.utc)
        await invite.save()
        return invite

    async def set_vote(
        self,
        item_id: str,
        user_id: str,
        vote_type: ListItemVoteType,
    ) -> ItemVote:
        vote = await ItemVote.find_one(
            ItemVote.item_id == item_id,
            ItemVote.user_id == user_id,
        )
        if vote:
            vote.vote_type = vote_type
            vote.updated_at = datetime.now(timezone.utc)
            await vote.save()
            return vote

        vote = ItemVote(item_id=item_id, user_id=user_id, vote_type=vote_type)
        await vote.insert()
        return vote

    async def get_item_vote(self, item_id: str, user_id: str) -> ItemVote | None:
        return await ItemVote.find_one(
            ItemVote.item_id == item_id,
            ItemVote.user_id == user_id,
        )

    async def remove_vote(self, item_id: str, user_id: str) -> bool:
        vote = await ItemVote.find_one(
            ItemVote.item_id == item_id,
            ItemVote.user_id == user_id,
        )
        if not vote:
            return False
        await vote.delete()
        return True

    async def get_votes_for_items(self, item_ids: list[str]) -> list[ItemVote]:
        if not item_ids:
            return []
        return await ItemVote.find({"item_id": {"$in": item_ids}}).to_list()
