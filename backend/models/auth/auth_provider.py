from beanie import Document
from pydantic import BaseModel
from typing import List, Optional
from pymongo import ASCENDING, IndexModel


class AuthProvider(Document):
    name: str
    image_url: str
    client_id: str
    client_secret: str
    auth_endpoint: str
    token_endpoint: str
    user_endpoint: str
    scopes: str
    id_field: str
    username_field: str
    email_field: Optional[str] = None
    avatar_field: Optional[str] = None
    is_active: bool = True

    class Settings:
        name = "providers"
        indexes = [
            IndexModel(
                [("name", ASCENDING)],
                unique=True,
                name="uq_provider_name",
            )
        ]


class ProviderResponse(BaseModel):
    name: str
    image_url: str


class ProvidersListResponse(BaseModel):
    providers: List[ProviderResponse]
