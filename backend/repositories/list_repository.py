from datetime import datetime, timezone

from models.lists import (
    ItemVote,
    ListInviteLink,
    ListItem,
    ListItemVoteType,
    ListMember,
    UserList,
)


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
        lists: list[UserList] = []
        for list_id in set(list_ids):
            user_list = await self.get_list_by_id(list_id)
            if user_list:
                lists.append(user_list)
        return lists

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
        await user_list.delete()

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

    async def create_item(self, list_id: str, url: str, added_by_user_id: str) -> ListItem:
        item = ListItem(list_id=list_id, url=url, added_by_user_id=added_by_user_id)
        await item.insert()
        await self.touch_list(list_id)
        return item

    async def get_item_by_id(self, item_id: str) -> ListItem | None:
        return await ListItem.get(item_id)

    async def list_items(self, list_id: str) -> list[ListItem]:
        return await ListItem.find(ListItem.list_id == list_id).to_list()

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
            ListInviteLink.is_active == True,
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
