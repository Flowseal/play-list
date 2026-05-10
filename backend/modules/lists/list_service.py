import asyncio
from typing import Optional
from uuid import uuid4

from fastapi import Depends, HTTPException

from models.lists import (
    InviteCreateRequest,
    InviteLinkResponse,
    InviteLinksResponse,
    ItemNotifyCandidatesResponse,
    ItemNotifyRequest,
    ItemNotifyResponse,
    JoinInviteResponse,
    ListCollectionResponse,
    ListCreateRequest,
    ListItem,
    ListItemCreateRequest,
    ListItemResponse,
    ListItemsResponse,
    ItemVotesResponse,
    ListItemVoteType,
    ListMember,
    ListMemberResponse,
    ListMembersResponse,
    ListSummaryResponse,
    ListUpdateRequest,
    ShareUserRequest,
    UserList,
    VoteUserResponse,
    VoteRequest,
)
from modules.notifications.notification_service import NotificationService
from repositories.auth_repository import AuthRepository
from repositories.list_repository import ListRepository
from repositories.notification_repository import NotificationRepository
from repositories.social_repository import SocialRepository
from .list_item_metadata_service import ListItemMetadataService


class ListService:
    ALLOWED_URL_PREFIXES = (
        "https://store.steampowered.com/app/",
        "https://www.curseforge.com/minecraft/modpacks/",
    )

    def __init__(
        self,
        list_repository: ListRepository = Depends(),
        auth_repository: AuthRepository = Depends(),
        metadata_service: ListItemMetadataService = Depends(),
        notification_service: NotificationService = Depends(),
        social_repository: SocialRepository = Depends(),
        notification_repository: NotificationRepository = Depends(),
    ):
        self.list_repository = list_repository
        self.auth_repository = auth_repository
        self.metadata_service = metadata_service
        self.notification_service = notification_service
        self.social_repository = social_repository
        self.notification_repository = notification_repository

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
        return await self._to_list_summary(user_list, can_add=True, can_remove=True)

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
            results.append(
                await self._to_list_summary(user_list, can_add=True, can_remove=True)
            )

        for user_list in shared_lists:
            membership = membership_map.get(str(user_list.id))
            if membership:
                results.append(
                    await self._to_list_summary(
                        user_list,
                        can_add=membership.can_add,
                        can_remove=membership.can_remove,
                    )
                )

        return ListCollectionResponse(lists=results)

    async def get_list(
        self,
        list_id: str,
        current_user_id: Optional[str],
    ) -> ListSummaryResponse:
        user_list = await self._get_list_or_404(list_id)
        can_read, can_add, can_remove = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")
        return await self._to_list_summary(
            user_list,
            can_add=can_add,
            can_remove=can_remove,
        )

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
        return await self._to_list_summary(updated, can_add=True, can_remove=True)

    async def delete_list(self, list_id: str, current_user_id: str) -> None:
        user_list = await self._get_list_or_404(list_id)
        self._ensure_owner(user_list, current_user_id)
        await self.list_repository.delete_list(user_list)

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

        source = await self.metadata_service.ensure_metadata_for_url(
            payload.url,
            force_reparse=True,
        )

        if await self._has_source_duplicate_in_list(str(user_list.id), source.source_key):
            await self.metadata_service.request_reparse(source.source_key)
            raise HTTPException(
                status_code=409,
                detail="Этот элемент уже есть в списке.",
            )

        item = await self.list_repository.create_item(
            list_id=str(user_list.id),
            url=source.normalized_url,
            added_by_user_id=current_user_id,
        )
        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def get_list_items(
        self,
        list_id: str,
        current_user_id: Optional[str],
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
        metadata_results = await asyncio.gather(
            *[self.metadata_service.get_item_metadata(item) for item in items]
        )
        metadata_by_item_id = {
            str(item.id): metadata
            for item, metadata in zip(items, metadata_results)
        }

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
                    metadata=metadata_by_item_id.get(item_id),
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
        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read:
            raise HTTPException(status_code=403, detail="List is not accessible")

        item = await self.list_repository.get_item_by_id(item_id)
        if not item or item.list_id != str(user_list.id):
            raise HTTPException(status_code=404, detail="List item not found")

        is_owner = user_list.owner_id == current_user_id
        is_item_author = item.added_by_user_id == current_user_id
        if not is_owner and not is_item_author:
            raise HTTPException(
                status_code=403,
                detail="You can delete only items added by you",
            )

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
                list=await self._to_list_summary(user_list, can_add=True, can_remove=True),
                membership=None,
            )

        member = await self.list_repository.upsert_member(
            list_id=str(user_list.id),
            user_id=current_user_id,
            can_add=invite.can_add,
            can_remove=invite.can_remove,
        )
        return JoinInviteResponse(
            list=await self._to_list_summary(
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
        notification_id: str | None = None,
    ) -> ListItemResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read and not await self._can_access_via_notification(
            notification_id=notification_id,
            current_user_id=current_user_id,
            item_id=str(item.id),
        ):
            raise HTTPException(status_code=403, detail="List is not accessible")

        existing_vote = await self.list_repository.get_item_vote(
            item_id=str(item.id),
            user_id=current_user_id,
        )

        await self.list_repository.set_vote(
            item_id=str(item.id),
            user_id=current_user_id,
            vote_type=payload.vote_type,
        )

        if payload.vote_type == ListItemVoteType.like and (
            existing_vote is None or existing_vote.vote_type != ListItemVoteType.like
        ):
            await self.notification_service.notify_item_liked(
                item=item,
                user_list=user_list,
                actor_user_id=current_user_id,
            )

        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def notify_item(
        self,
        item_id: str,
        current_user_id: str,
        payload: ItemNotifyRequest | None,
    ) -> ItemNotifyResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, can_add, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read or not can_add:
            raise HTTPException(status_code=403, detail="No rights to notify users")

        normalized_payload = payload or ItemNotifyRequest()

        if normalized_payload.mode == "selected":
            candidate_user_ids = await self._get_notify_candidate_user_ids(
                user_list=user_list,
                actor_user_id=current_user_id,
                item_id=str(item.id),
            )
            selected_user_ids = set(normalized_payload.recipient_user_ids)
            target_user_ids = selected_user_ids.intersection(candidate_user_ids)

            sent_count = await self.notification_service.notify_item_bell(
                item=item,
                user_list=user_list,
                actor_user_id=current_user_id,
                recipient_user_ids=target_user_ids,
            )
            return ItemNotifyResponse(sent_count=sent_count)

        sent_count = await self.notification_service.notify_item_bell(
            item=item,
            user_list=user_list,
            actor_user_id=current_user_id,
        )

        return ItemNotifyResponse(sent_count=sent_count)

    async def remove_vote(
        self,
        item_id: str,
        current_user_id: str,
        notification_id: str | None = None,
    ) -> ListItemResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read and not await self._can_access_via_notification(
            notification_id=notification_id,
            current_user_id=current_user_id,
            item_id=str(item.id),
        ):
            raise HTTPException(status_code=403, detail="List is not accessible")

        await self.list_repository.remove_vote(
            item_id=str(item.id),
            user_id=current_user_id,
        )
        return await self._build_item_response(item=item, current_user_id=current_user_id)

    async def get_item_votes(
        self,
        item_id: str,
        current_user_id: Optional[str],
        notification_id: str | None = None,
    ) -> ItemVotesResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, _, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read and not await self._can_access_via_notification(
            notification_id=notification_id,
            current_user_id=current_user_id,
            item_id=str(item.id),
        ):
            raise HTTPException(status_code=403, detail="List is not accessible")

        votes = await self.list_repository.get_votes_for_items([str(item.id)])
        voter_ids = [vote.user_id for vote in votes]
        users = await self.auth_repository.get_users_by_ids(voter_ids)
        users_map = {str(user.id): user for user in users}

        likes: list[VoteUserResponse] = []
        dislikes: list[VoteUserResponse] = []

        for vote in votes:
            user = users_map.get(vote.user_id)
            if not user:
                continue

            voter = VoteUserResponse(
                id=str(user.id),
                username=user.username,
                avatar_url=user.avatar_url,
            )
            if vote.vote_type == ListItemVoteType.like:
                likes.append(voter)
            else:
                dislikes.append(voter)

        return ItemVotesResponse(likes=likes, dislikes=dislikes)

    async def get_notify_candidates(
        self,
        item_id: str,
        current_user_id: str,
        query: str,
    ) -> ItemNotifyCandidatesResponse:
        item = await self._get_item_or_404(item_id)
        user_list = await self._get_list_or_404(item.list_id)

        can_read, can_add, _ = await self._get_list_permissions(
            user_list=user_list,
            user_id=current_user_id,
        )
        if not can_read or not can_add:
            raise HTTPException(status_code=403, detail="No rights to notify users")

        access_user_ids = await self._get_notify_access_user_ids(user_list)
        candidate_user_ids = await self._get_notify_candidate_user_ids(
            user_list=user_list,
            actor_user_id=current_user_id,
            item_id=str(item.id),
        )

        suggested_ids = list(access_user_ids.intersection(candidate_user_ids))
        suggested_users = await self.auth_repository.get_users_by_ids(suggested_ids)
        suggested_responses = [
            VoteUserResponse(
                id=str(user.id),
                username=user.username,
                avatar_url=user.avatar_url,
            )
            for user in suggested_users
        ]
        suggested_responses.sort(key=lambda user: user.username.lower())

        search_responses: list[VoteUserResponse] = []
        trimmed_query = query.strip()
        if trimmed_query:
            searched_users = await self.auth_repository.search_users_by_username(trimmed_query, limit=50)
            for user in searched_users:
                user_id = str(user.id)
                if user_id not in candidate_user_ids:
                    continue
                search_responses.append(
                    VoteUserResponse(
                        id=user_id,
                        username=user.username,
                        avatar_url=user.avatar_url,
                    )
                )

        return ItemNotifyCandidatesResponse(
            suggested_users=suggested_responses,
            users=search_responses,
        )

    async def _build_item_response(
        self,
        item: ListItem,
        current_user_id: Optional[str],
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
            metadata=await self.metadata_service.get_item_metadata(item),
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
        user_id: Optional[str],
    ) -> tuple[bool, bool, bool]:
        if user_id is None:
            if user_list.is_public:
                return True, False, False
            return False, False, False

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

    async def _has_source_duplicate_in_list(self, list_id: str, source_key: str) -> bool:
        existing_items = await self.list_repository.list_items(list_id)
        for existing_item in existing_items:
            existing_source_key = self.metadata_service.try_get_source_key(existing_item.url)
            if existing_source_key == source_key:
                return True
        return False

    async def _can_access_via_notification(
        self,
        notification_id: str | None,
        current_user_id: str | None,
        item_id: str,
    ) -> bool:
        if not notification_id or not current_user_id:
            return False

        notification = await self.notification_repository.get_by_id(notification_id)
        if not notification:
            return False

        if notification.user_id != current_user_id:
            return False

        return notification.item_id == item_id

    async def _get_notify_access_user_ids(self, user_list: UserList) -> set[str]:
        members = await self.list_repository.list_members(str(user_list.id))
        user_ids = {member.user_id for member in members}
        user_ids.add(user_list.owner_id)
        return user_ids

    async def _get_notify_candidate_user_ids(
        self,
        user_list: UserList,
        actor_user_id: str,
        item_id: str,
    ) -> set[str]:
        access_user_ids = await self._get_notify_access_user_ids(user_list)
        followers = await self.social_repository.get_followers(actor_user_id)

        candidate_user_ids = set(access_user_ids)
        candidate_user_ids.update({follow.follower_id for follow in followers})

        votes = await self.list_repository.get_votes_for_items([item_id])
        voted_user_ids = {vote.user_id for vote in votes}

        candidate_user_ids.difference_update(voted_user_ids)
        candidate_user_ids.discard(actor_user_id)
        return candidate_user_ids

    async def _to_list_summary(
        self,
        user_list: UserList,
        can_add: bool,
        can_remove: bool,
    ) -> ListSummaryResponse:
        items = await self.list_repository.list_items(str(user_list.id))
        preview_item_url = self._select_preview_item_url(items)

        return ListSummaryResponse(
            id=str(user_list.id),
            name=user_list.name,
            owner_id=user_list.owner_id,
            is_public=user_list.is_public,
            created_at=user_list.created_at,
            updated_at=user_list.updated_at,
            items_count=len(items),
            preview_item_url=preview_item_url,
            can_add=can_add,
            can_remove=can_remove,
        )

    def _select_preview_item_url(self, items: list[ListItem]) -> str | None:
        if not items:
            return None

        type_counts = {"steam": 0, "modpack": 0, "other": 0}
        for item in items:
            type_counts[self._resolve_item_type(item.url)] += 1

        preferred_type = max(
            type_counts,
            key=lambda item_type: (type_counts[item_type], item_type != "other"),
        )

        for item in items:
            if self._resolve_item_type(item.url) == preferred_type:
                return item.url

        return items[0].url

    def _resolve_item_type(self, url: str) -> str:
        if url.startswith(self.ALLOWED_URL_PREFIXES[0]):
            return "steam"
        if url.startswith(self.ALLOWED_URL_PREFIXES[1]):
            return "modpack"
        return "other"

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
