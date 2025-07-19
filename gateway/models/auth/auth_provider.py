from beanie import Document
from enum import Enum

class Provider(Enum):
    DISCORD = "Discord"
    TWITCH = "Twitch"

class AuthProvider(Document):
    name: Provider
    url: str
    image_url: str
    client_id: str
    client_secret: str
    redirect_uri: str
    is_active: bool = True
    
    class Settings:
        name = "providers"