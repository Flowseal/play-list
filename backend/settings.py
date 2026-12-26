from dotenv import load_dotenv
from typing import Optional

from pydantic import SecretStr
from pydantic_settings import BaseSettings

load_dotenv()


class Settings(BaseSettings):
    # Database
    mongo_root_username: str
    mongo_root_password: str
    mongo_host: str
    mongo_port: int

    # JWT
    jwt_secret_key: str
    jwt_access_token_expire_minutes: int = 15
    jwt_refresh_token_expire_days: int = 30
    cookie_secure: bool = True

    # Domain
    domain: Optional[str] = None
    frontend_url: str = "http://localhost:5173"
    vite_backend_url: Optional[str] = "http://localhost:8000"

    # Unset flags preserve providers configured in MongoDB.
    oidc_discord_enabled: bool | None = None
    oidc_discord_client_id: str = ""
    oidc_discord_secret: SecretStr = SecretStr("")
    oidc_twitch_enabled: bool | None = None
    oidc_twitch_client_id: str = ""
    oidc_twitch_secret: SecretStr = SecretStr("")

    # CORS
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:8080"]

    curseforge_api_key: Optional[str] = None
    list_item_metadata_reparse_interval_seconds: int = 86400
    list_item_metadata_reparse_delay_seconds: int = 2

    class Config:
        env_file = ".env"
        case_sensitive = False


settings = Settings()
