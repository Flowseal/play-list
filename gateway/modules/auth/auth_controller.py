from fastapi import APIRouter
from fastapi.responses import JSONResponse, RedirectResponse

from models.auth import Provider
from .auth_service import AuthService
from .providers import ProviderProtocol, DiscordProvider, TwitchProvider

router = APIRouter()
service = AuthService()
providers: dict[str, ProviderProtocol] = {
    Provider.DISCORD: DiscordProvider(service),
    Provider.TWITCH: TwitchProvider(service)
}


@router.get("/providers")
async def get_available_providers():
    providers = await service.get_available_providers()
    return JSONResponse(content={
        "providers": [
            {
                "name": provider.name,
                "url": provider.url,
                "image_url": provider.image_url
            }
            for provider in providers
        ]
    })


@router.get("/discord")
async def discord_auth():
    auth_url = await providers[Provider.DISCORD].get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/discord/callback")
async def discord_callback(code: str, state: str):
    user = await providers[Provider.DISCORD].handle_callback(code, state)
    
    return JSONResponse(content={
        "user": {
            "id": str(user.id),
            "username": user.username,
            "email": user.email,
            "avatar_url": user.avatar_url,
            "created_at": user.created_at.isoformat()
        }
    })


@router.get("/twitch")
async def twitch_auth():
    auth_url = await providers[Provider.TWITCH].get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/twitch/callback")
async def twitch_callback(code: str, state: str):
    user = await providers[Provider.TWITCH].handle_callback(code, state)
    
    return JSONResponse(content={
        "user": {
            "id": str(user.id),
            "username": user.username,
            "email": user.email,
            "avatar_url": user.avatar_url,
            "created_at": user.created_at.isoformat()
        }
    })