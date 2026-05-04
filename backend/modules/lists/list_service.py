from uuid import uuid4

from fastapi import Depends, HTTPException

from models.lists import (
    InviteCreateRequest,
    InviteLinkResponse,
    InviteLinksResponse,
    JoinInviteResponse,
    ListCollectionResponse,
    ListCreateRequest,
    ListItem,
    ListItemCreateRequest,
    ListItemResponse,
    ListItemsResponse,
    ListItemVoteType,
    ListMember,
    ListMemberResponse,
    ListMembersResponse,
    ListSummaryResponse,
    ListUpdateRequest,
    ShareUserRequest,
    UserList,
    VoteRequest,
)
from repositories.auth_repository import AuthRepository
from repositories.list_repository import ListRepository


class ListService:
    ALLOWED_URL_PREFIXES = (
        "https://store.steampowered.com/app/",
        "https://www.curseforge.com/minecraft/modpacks/",
    )

    def __init__(
        self,
        list_repository: ListRepository = Depends(),
        auth_repository: AuthRepository = Depends(),
    ):
        self.list_repository = list_repository
        self.auth_repository = auth_repository

    async def create_list(
        self,
        current_user_id: str,
        payload: ListCreateRequest,
    ) -> ListSummaryResponse:
        user_list = await self.list_repository.create_list(
            owner_id=current_user_id,
            name=payload.name,
            is_public=payload.is_public,
        )
        return self._to_list_summary(user_list, can_add=True, can_remove=True)

    async def get_my_lists(self, current_user_id: str) -> ListCollectionResponse:
        owned_lists = await self.list_repository.get_owned_lists(current_user_id)
        memberships = await self.list_repository.get_user_memberships(current_user_id)
        membership_map = {membership.list_id: membership for membership in memberships}

        shared_ids = [
            membership.list_id
            for membership in memberships
            if membership.list_id not in {str(user_list.id) for user_list in owned_lists}
        ]
        shared_lists = await self.list_repository.get_lists_by_ids(shared_ids)

        results: list[ListSummaryResponse] = []
        for user_list in owned_lists:
            results.append(self._to_list_summary(user_list, can_add=True, can_remove=True))

        for user_list in shared_lists:
            membership = membership_map.get(str(user_list.id))
            if membership:
                results.append(
                    self._to_list_summary(
                        user_list,
                        can_add=membership.can_add,
                        can_remove=membership.can_remove,
                    )
                )

        return ListCollectionResponse(lists=results)

    async def get_list(self, list_id: str, current_user_id: str) -> ListSummaryResponse:
        user_list = await self._get_list_or_404(list_id)
        can_read, can_add, can_remove = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")
        return self._to_list_summary(user_list, can_add=can_add, can_remove=can_remove)

    async def update_list(
        self,
        list_id: str,
        current_user_id: str,
        payload: ListUpdateRequest,
    ) -> ListSummaryResponse:
        if payload.name is None and payload.is_public is None:
            raise HTTPException(status_code=400, detail="No fields to update")

        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        updated = await self.list_repository.update_list(
            user_list=user_list,
            name=payload.name,
            is_public=payload.is_public,
        )
        return self._to_list_summary(updated, can_add=True, can_remove=True)

    async def add_item(
        self,
        list_id: str,
        current_user_id: str,
        payload: ListItemCreateRequest,
    ) -> ListItemResponse:
        user_list = await self._get_list_or_404(list_id)
        can_read, can_add, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read or not can_add:
            raise HTTPException(status_code=403, detail="No rights to add items")

        self._validate_source_url(payload.url)

        item = await self.list_repository.create_item(
            list_id=str(user_list.id),
            url=payload.url,
            added_by_user_id=current_user_id,
        )
        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def get_list_items(
        self,
        list_id: str,
        current_user_id: str,
    ) -> ListItemsResponse:
        user_list = await self._get_list_or_404(list_id)
        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")

        items = await self.list_repository.list_items(str(user_list.id))
        votes = await self.list_repository.get_votes_for_items([str(item.id) for item in items])

        vote_counters: dict[str, dict[str, int]] = {}
        current_votes: dict[str, ListItemVoteType] = {}

        for vote in votes:
            item_id = vote.item_id
            if item_id not in vote_counters:
                vote_counters[item_id] = {"like": 0, "dislike": 0}
            vote_counters[item_id][vote.vote_type.value] += 1
            if vote.user_id == current_user_id:
                current_votes[item_id] = vote.vote_type

        result_items: list[ListItemResponse] = []
        for item in items:
            item_id = str(item.id)
            counters = vote_counters.get(item_id, {"like": 0, "dislike": 0})
            result_items.append(
                ListItemResponse(
                    id=item_id,
                    list_id=item.list_id,
                    url=item.url,
                    added_by_user_id=item.added_by_user_id,
                    created_at=item.created_at,
                    likes=counters["like"],
                    dislikes=counters["dislike"],
                    current_vote=current_votes.get(item_id),
                )
            )

        return ListItemsResponse(items=result_items)

    async def delete_item(
        self,
        list_id: str,
        item_id: str,
        current_user_id: str,
    ) -> None:
        user_list = await self._get_list_or_404(list_id)
        can_read, _, can_remove = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read or not can_remove:
            raise HTTPException(status_code=403, detail="No rights to delete items")

        item = await self.list_repository.get_item_by_id(item_id)
        if not item or item.list_id != str(user_list.id):
            raise HTTPException(status_code=404, detail="List item not found")

        await self.list_repository.delete_item(item)

    async def share_with_user(
        self,
        list_id: str,
        current_user_id: str,
        payload: ShareUserRequest,
    ) -> ListMemberResponse:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        if payload.user_id == current_user_id:
            raise HTTPException(status_code=400, detail="Owner already has access")

        target_user = await self.auth_repository.get_user_by_id(payload.user_id)
        if not target_user:
            raise HTTPException(status_code=404, detail="Target user not found")

        member = await self.list_repository.upsert_member(
            list_id=str(user_list.id),
            user_id=payload.user_id,
            can_add=payload.can_add,
            can_remove=payload.can_remove,
        )
        return self._to_member_response(member)

    async def list_shared_users(
        self,
        list_id: str,
        current_user_id: str,
    ) -> ListMembersResponse:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        members = await self.list_repository.list_members(str(user_list.id))
        return ListMembersResponse(
            members=[self._to_member_response(member) for member in members]
        )

    async def remove_shared_user(
        self,
        list_id: str,
        target_user_id: str,
        current_user_id: str,
    ) -> None:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        if target_user_id == current_user_id:
            raise HTTPException(status_code=400, detail="Owner cannot be removed")

        deleted = await self.list_repository.delete_member(
            list_id=str(user_list.id),
            user_id=target_user_id,
        )
        if not deleted:
            raise HTTPException(status_code=404, detail="Shared user not found")

    async def create_invite(
        self,
        list_id: str,
        current_user_id: str,
        payload: InviteCreateRequest,
    ) -> InviteLinkResponse:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        invite = await self.list_repository.create_invite(
            list_id=str(user_list.id),
            token=str(uuid4()),
            created_by_user_id=current_user_id,
            can_add=payload.can_add,
            can_remove=payload.can_remove,
        )
        return self._to_invite_response(invite)

    async def list_invites(
        self,
        list_id: str,
        current_user_id: str,
    ) -> InviteLinksResponse:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        invites = await self.list_repository.list_invites(str(user_list.id))
        return InviteLinksResponse(
            invites=[self._to_invite_response(invite) for invite in invites]
        )

    async def deactivate_invite(
        self,
        list_id: str,
        invite_id: str,
        current_user_id: str,
    ) -> None:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)

        invite = await self.list_repository.get_invite_by_id(invite_id)
        if not invite or invite.list_id != str(user_list.id):
            raise HTTPException(status_code=404, detail="Invite not found")

        await self.list_repository.deactivate_invite(invite)

    async def join_by_invite(
        self,
        token: str,
        current_user_id: str,
    ) -> JoinInviteResponse:
        invite = await self.list_repository.get_active_invite_by_token(token)
        if not invite:
            raise HTTPException(status_code=404, detail="Invite not found or inactive")

        user_list = await self._get_list_or_404(invite.list_id)

        if user_list.owner_id == current_user_id:
            return JoinInviteResponse(
                list=self._to_list_summary(user_list, can_add=True, can_remove=True),
                membership=None,
            )

        member = await self.list_repository.upsert_member(
            list_id=str(user_list.id),
            user_id=current_user_id,
            can_add=invite.can_add,
            can_remove=invite.can_remove,
        )
        return JoinInviteResponse(
            list=self._to_list_summary(
                user_list,
                can_add=member.can_add,
                can_remove=member.can_remove,
            ),
            membership=self._to_member_response(member),
        )

    async def set_vote(
        self,
        item_id: str,
        current_user_id: str,
        payload: VoteRequest,
    ) -> ListItemResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")

        await self.list_repository.set_vote(
            item_id=str(item.id),
            user_id=current_user_id,
            vote_type=payload.vote_type,
        )
        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def remove_vote(self, item_id: str, current_user_id: str) -> ListItemResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")

        await self.list_repository.remove_vote(
            item_id=str(item.id),
            user_id=current_user_id,
        )
        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def _build_item_response(
        self,
        item: ListItem,
        current_user_id: str,
    ) -> ListItemResponse:
        votes = await self.list_repository.get_votes_for_items([str(item.id)])

        likes = 0
        dislikes = 0
        current_vote: ListItemVoteType | None = None

        for vote in votes:
            if vote.vote_type == ListItemVoteType.like:
                likes += 1
            else:
                dislikes += 1

            if vote.user_id == current_user_id:
                current_vote = vote.vote_type

        return ListItemResponse(
            id=str(item.id),
            list_id=item.list_id,
            url=item.url,
            added_by_user_id=item.added_by_user_id,
            created_at=item.created_at,
            likes=likes,
            dislikes=dislikes,
            current_vote=current_vote,
        )

    async def _get_item_or_404(self, item_id: str) -> ListItem:
        item = await self.list_repository.get_item_by_id(item_id)
        if not item:
            raise HTTPException(status_code=404, detail="List item not found")
        return item

    async def _get_list_or_404(self, list_id: str) -> UserList:
        user_list = await self.list_repository.get_list_by_id(list_id)
        if not user_list:
            raise HTTPException(status_code=404, detail="List not found")
        return user_list

    async def _get_list_permissions(
        self,
        user_list: UserList,
        user_id: str,
    ) -> tuple[bool, bool, bool]:
        if user_list.owner_id == user_id:
            return True, True, True

        membership = await self.list_repository.get_member(
            list_id=str(user_list.id),
            user_id=user_id,
        )
        if membership:
            return True, membership.can_add, membership.can_remove

        if user_list.is_public:
            return True, False, False

        return False, False, False

    def _ensure_owner(self, user_list: UserList, user_id: str) -> None:
        if user_list.owner_id != user_id:
            raise HTTPException(status_code=403, detail="Only owner can perform this action")

    def _validate_source_url(self, url: str) -> None:
        if not url.startswith(self.ALLOWED_URL_PREFIXES):
            raise HTTPException(
                status_code=400,
                detail="Source is not allowed",
            )

    def _to_list_summary(
        self,
        user_list: UserList,
        can_add: bool,
        can_remove: bool,
    ) -> ListSummaryResponse:
        return ListSummaryResponse(
            id=str(user_list.id),
            name=user_list.name,
            owner_id=user_list.owner_id,
            is_public=user_list.is_public,
            created_at=user_list.created_at,
            updated_at=user_list.updated_at,
            can_add=can_add,
            can_remove=can_remove,
        )

    def _to_member_response(self, member: ListMember) -> ListMemberResponse:
        return ListMemberResponse(
            id=str(member.id),
            list_id=member.list_id,
            user_id=member.user_id,
            can_add=member.can_add,
            can_remove=member.can_remove,
            created_at=member.created_at,
        )

    def _to_invite_response(self, invite) -> InviteLinkResponse:
        return InviteLinkResponse(
            id=str(invite.id),
            list_id=invite.list_id,
            token=invite.token,
            can_add=invite.can_add,
            can_remove=invite.can_remove,
            is_active=invite.is_active,
            created_at=invite.created_at,
        )
