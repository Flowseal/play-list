from datetime import datetime, timezone

from models.notifications import Notification, NotificationType


class NotificationRepository:
    async def list_unread_for_user(self, user_id: str) -> list[Notification]:
        return await Notification.find(
            {
                "user_id": user_id,
                "is_read": False,
            }
        ).sort([("updated_at", -1)]).to_list()

    async def get_by_id(self, notification_id: str) -> Notification | None:
        return await Notification.get(notification_id)

    async def mark_as_read(self, notification: Notification) -> Notification:
        notification.is_read = True
        notification.updated_at = datetime.now(timezone.utc)
        await notification.save()
        return notification

    async def find_unread_like_group(self, user_id: str, item_id: str) -> Notification | None:
        return await Notification.find_one(
            {
                "user_id": user_id,
                "item_id": item_id,
                "notification_type": NotificationType.item_like.value,
                "is_read": False,
            }
        )

    async def find_unread_bell_group(self, user_id: str, item_id: str) -> Notification | None:
        return await Notification.find_one(
            {
                "user_id": user_id,
                "item_id": item_id,
                "notification_type": NotificationType.item_bell.value,
                "is_read": False,
            }
        )

    async def append_actor(self, notification: Notification, actor_user_id: str) -> Notification:
        if actor_user_id in notification.actor_user_ids:
            return notification

        notification.actor_user_ids.append(actor_user_id)
        notification.updated_at = datetime.now(timezone.utc)
        await notification.save()
        return notification

    async def create_notification(
        self,
        user_id: str,
        list_id: str,
        item_id: str,
        notification_type: NotificationType,
        actor_user_ids: list[str],
    ) -> Notification:
        notification = Notification(
            user_id=user_id,
            list_id=list_id,
            item_id=item_id,
            notification_type=notification_type,
            actor_user_ids=actor_user_ids,
        )
        await notification.insert()
        return notification
