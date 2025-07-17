from enum import Enum
from beanie import Document
from pydantic import Field
from typing import Optional
from datetime import datetime, timezone

class Role(Enum):
    ADMIN = "admin"
    MODER = "moder"
    USER = "user"

class User(Document):
    username: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    provider_id: str
    provider_user_id: str
    role: Role = Role.USER
    suspended: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    class Settings:
        name = "users"