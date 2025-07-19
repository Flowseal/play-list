from typing import Protocol
from models.auth import User
from .discord_provider import DiscordProvider
from .twitch_provider import TwitchProvider

class ProviderProtocol(Protocol):
    async def get_auth_url(self) -> str:
        """Generates the authorization URL for the provider"""
        ...
    
    async def handle_callback(self, code: str, state: str = "") -> User:
        """Handles the callback from the provider and returns the user"""
        ...