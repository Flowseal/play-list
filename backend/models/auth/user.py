from enum import Enum
from beanie import Document
from pydantic import BaseModel, Field, field_validator
from typing import Optional
from datetime import datetime, timezone
from pymongo import ASCENDING, IndexModel


class Role(Enum):
    admin = "admin"
    moder = "moder"
    user = "user"


class User(Document):
    username: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    provider_id: str
    provider_user_id: str
    role: Role = Role.user
    suspended: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "users"
        indexes = [
            IndexModel(
                [("provider_id", ASCENDING), ("provider_user_id", ASCENDING)],
                unique=True,
                name="uq_provider_id_provider_user_id",
            )
        ]


class UserResponse(BaseModel):
    id: str
    username: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    role: Role
    suspended: bool
    created_at: datetime

    class Config:
        from_attributes = True

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)
