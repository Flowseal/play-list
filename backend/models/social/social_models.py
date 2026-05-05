from datetime import datetime, timezone
from typing import Optional

from beanie import Document
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, IndexModel


class Follow(Document):
    follower_id: str
    followee_id: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "follows"
        indexes = [
            IndexModel([("follower_id", ASCENDING)]),
            IndexModel([("followee_id", ASCENDING)]),
            IndexModel(
                [("follower_id", ASCENDING), ("followee_id", ASCENDING)],
                unique=True,
                name="uq_follower_followee",
            ),
        ]


class UserProfileResponse(BaseModel):
    id: str
    username: str
    avatar_url: Optional[str] = None
    created_at: datetime
    role: str

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class FollowResponse(BaseModel):
    id: str
    follower_id: str
    followee_id: str
    created_at: datetime

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class FollowingListResponse(BaseModel):
    users: list[UserProfileResponse]
