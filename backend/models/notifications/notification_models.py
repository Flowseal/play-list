from datetime import datetime, timezone
from enum import Enum

from beanie import Document
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, IndexModel

from models.lists import ListItemResponse


class NotificationType(str, Enum):
    item_like = "item_like"
    item_bell = "item_bell"


class Notification(Document):
    user_id: str
    list_id: str
    item_id: str
    notification_type: NotificationType
    actor_user_ids: list[str] = Field(default_factory=list)
    is_read: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "notifications"
        indexes = [
            IndexModel(
                [("user_id", ASCENDING), ("is_read", ASCENDING), ("updated_at", DESCENDING)],
                name="idx_notifications_user_read_updated",
            ),
            IndexModel(
                [
                    ("user_id", ASCENDING),
                    ("item_id", ASCENDING),
                    ("notification_type", ASCENDING),
                    ("is_read", ASCENDING),
                ],
                name="idx_notifications_grouping",
            ),
        ]


class NotificationActorResponse(BaseModel):
    id: str
    username: str
    avatar_url: str | None = None

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class NotificationResponse(BaseModel):
    id: str
    list_id: str
    item_id: str
    notification_type: NotificationType
    actors: list[NotificationActorResponse] = Field(default_factory=list)
    item: ListItemResponse
    is_read: bool
    created_at: datetime
    updated_at: datetime

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class NotificationCollectionResponse(BaseModel):
    notifications: list[NotificationResponse]
