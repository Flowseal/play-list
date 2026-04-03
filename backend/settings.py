from dotenv import load_dotenv
from typing import Optional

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

    # CORS
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:8080"]

    class Config:
        env_file = ".env"
        case_sensitive = False


settings = Settings()
