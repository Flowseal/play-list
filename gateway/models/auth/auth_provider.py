from beanie import Document

class AuthProvider(Document):
    name: str
    url: str
    image_url: str
    client_id: str
    client_secret: str
    redirect_uri: str
    is_active: bool = True
    
    class Settings:
        name = "auth_providers"