from beanie import Document
from typing import Optional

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