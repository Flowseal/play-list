from fastapi import APIRouter, Request, Response, HTTPException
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
async def discord_callback(response: Response, code: str, state: str):
    user = await providers[Provider.DISCORD].handle_callback(code, state)
    service.set_access_token(response, user)
    service.set_refresh_token(response, user)
    
    return {"message": "OK"}


@router.get("/twitch")
async def twitch_auth():
    auth_url = await providers[Provider.TWITCH].get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/twitch/callback")
async def twitch_callback(response: Response, code: str, state: str):
    user = await providers[Provider.TWITCH].handle_callback(code, state)
    service.set_access_token(response, user)
    service.set_refresh_token(response, user)
    
    return {"message": "OK"}


@router.post("/refresh")
async def refresh_token(request: Request, response: Response):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token not found")
    
    try:
        user = await service.refresh_access_token(refresh_token)
        service.set_access_token(response, user)
        return {"message": "Token refreshed successfully"}
    except Exception as e:
        raise HTTPException(status_code=401, detail="Invalid refresh token")