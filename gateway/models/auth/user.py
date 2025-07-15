from beanie import Document
from pydantic import Field
from typing import Optional
from datetime import datetime, timezone

class User(Document):
    username: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    provider_id: str
    provider_user_id: str
    created_at: datetime = Field(default_factory=datetime.now(timezone.utc))
    
    class Settings:
        name = "users"