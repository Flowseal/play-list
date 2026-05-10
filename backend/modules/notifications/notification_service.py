import asyncio

from fastapi import Depends, HTTPException

from models.lists import ListItem, ListItemResponse, ListItemVoteType, UserList
from models.notifications import (
    NotificationActorResponse,
    NotificationCollectionResponse,
    NotificationResponse,
    NotificationType,
)
from repositories.auth_repository import AuthRepository
from repositories.list_repository import ListRepository
from repositories.notification_repository import NotificationRepository
from repositories.social_repository import SocialRepository
from modules.lists.list_item_metadata_service import ListItemMetadataService


class NotificationService:
    def __init__(
        self,
        notification_repository: NotificationRepository = Depends(),
        list_repository: ListRepository = Depends(),
        auth_repository: AuthRepository = Depends(),
        social_repository: SocialRepository = Depends(),
        metadata_service: ListItemMetadataService = Depends(),
    ):
        self.notification_repository = notification_repository
        self.list_repository = list_repository
        self.auth_repository = auth_repository
        self.social_repository = social_repository
        self.metadata_service = metadata_service

    async def get_notifications(self, current_user_id: str) -> NotificationCollectionResponse:
        notifications = await self.notification_repository.list_unread_for_user(current_user_id)
        if not notifications:
            return NotificationCollectionResponse(notifications=[])

        item_ids = list({notification.item_id for notification in notifications})
        items = await asyncio.gather(
            *[self.list_repository.get_item_by_id(item_id) for item_id in item_ids]
        )
        items_by_id = {
            str(item.id): item
            for item in items
            if item is not None
        }

        votes = await self.list_repository.get_votes_for_items(list(items_by_id.keys()))
        votes_by_item_id: dict[str, list] = {}
        for vote in votes:
            votes_by_item_id.setdefault(vote.item_id, []).append(vote)

        actor_ids = {
            actor_id
            for notification in notifications
            for actor_id in notification.actor_user_ids
        }
        users = await self.auth_repository.get_users_by_ids(list(actor_ids))
        users_map = {str(user.id): user for user in users}

        result: list[NotificationResponse] = []
        for notification in notifications:
            item = items_by_id.get(notification.item_id)
            if not item:
                continue

            actors = [
                NotificationActorResponse(
                    id=actor_id,
                    username=users_map[actor_id].username,
                    avatar_url=users_map[actor_id].avatar_url,
                )
                for actor_id in notification.actor_user_ids
                if actor_id in users_map
            ]

            item_response = await self._build_item_response(
                item=item,
                current_user_id=current_user_id,
                votes=votes_by_item_id.get(notification.item_id, []),
            )

            result.append(
                NotificationResponse(
                    id=str(notification.id),
                    list_id=notification.list_id,
                    item_id=notification.item_id,
                    notification_type=notification.notification_type,
                    actors=actors,
                    item=item_response,
                    is_read=notification.is_read,
                    created_at=notification.created_at,
                    updated_at=notification.updated_at,
                )
            )

        return NotificationCollectionResponse(notifications=result)

    async def mark_notification_as_read(self, notification_id: str, current_user_id: str) -> None:
        notification = await self.notification_repository.get_by_id(notification_id)
        if not notification or notification.user_id != current_user_id:
            raise HTTPException(status_code=404, detail="Notification not found")

        if notification.is_read:
            return

        await self.notification_repository.mark_as_read(notification)

    async def notify_item_liked(self, item: ListItem, user_list: UserList, actor_user_id: str) -> None:
        recipients = await self._get_list_collaborators(user_list)
        recipients.discard(actor_user_id)

        if not recipients:
            return

        for recipient_id in recipients:
            grouped = await self.notification_repository.find_unread_like_group(
                user_id=recipient_id,
                item_id=str(item.id),
            )
            if grouped:
                await self.notification_repository.append_actor(grouped, actor_user_id)
                continue

            await self.notification_repository.create_notification(
                user_id=recipient_id,
                list_id=item.list_id,
                item_id=str(item.id),
                notification_type=NotificationType.item_like,
                actor_user_ids=[actor_user_id],
            )

    async def notify_item_bell(
        self,
        item: ListItem,
        user_list: UserList,
        actor_user_id: str,
        recipient_user_ids: set[str] | None = None,
    ) -> int:
        if recipient_user_ids is None:
            recipients = await self._get_list_access_members(user_list)

            if user_list.is_public:
                followers = await self.social_repository.get_followers(user_list.owner_id)
                recipients.update({follow.follower_id for follow in followers})
        else:
            recipients = set(recipient_user_ids)

        votes = await self.list_repository.get_votes_for_items([str(item.id)])
        voted_user_ids = {vote.user_id for vote in votes}

        recipients.difference_update(voted_user_ids)
        recipients.discard(actor_user_id)

        if not recipients:
            return 0

        for recipient_id in recipients:
            grouped = await self.notification_repository.find_unread_bell_group(
                user_id=recipient_id,
                item_id=str(item.id),
            )
            if grouped:
                await self.notification_repository.append_actor(grouped, actor_user_id)
                continue

            await self.notification_repository.create_notification(
                user_id=recipient_id,
                list_id=item.list_id,
                item_id=str(item.id),
                notification_type=NotificationType.item_bell,
                actor_user_ids=[actor_user_id],
            )

        return len(recipients)

    async def _get_list_collaborators(self, user_list: UserList) -> set[str]:
        recipients = {user_list.owner_id}
        members = await self.list_repository.list_members(str(user_list.id))
        recipients.update({member.user_id for member in members if member.can_add})
        return recipients

    async def _get_list_access_members(self, user_list: UserList) -> set[str]:
        members = await self.list_repository.list_members(str(user_list.id))
        recipients = {member.user_id for member in members}
        recipients.add(user_list.owner_id)
        return recipients

    async def _build_item_response(
        self,
        item: ListItem,
        current_user_id: str,
        votes: list,
    ) -> ListItemResponse:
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
