from fastapi import APIRouter, Request, Response, HTTPException, Depends
from fastapi.responses import JSONResponse, RedirectResponse

from models.auth import Provider
from .auth_service import AuthService
from .providers import DiscordProvider, TwitchProvider

router = APIRouter()


@router.get("/providers")
async def get_available_providers(service: AuthService = Depends()):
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
async def discord_auth(discord_provider: DiscordProvider = Depends()):
    auth_url = await discord_provider.get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/discord/callback")
async def discord_callback(response: Response, code: str, state: str, discord_provider: DiscordProvider = Depends(), service: AuthService = Depends()):
    user = await discord_provider.handle_callback(code, state)
    service.set_access_token(response, user)
    service.set_refresh_token(response, user)
    
    return {"message": "OK"}


@router.get("/twitch")
async def twitch_auth(twitch_provider: TwitchProvider = Depends()):
    auth_url = await twitch_provider.get_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/twitch/callback")
async def twitch_callback(response: Response, code: str, state: str, twitch_provider: TwitchProvider = Depends(), service: AuthService = Depends()):
    user = await twitch_provider.handle_callback(code, state)
    service.set_access_token(response, user)
    service.set_refresh_token(response, user)
    
    return {"message": "OK"}


@router.post("/refresh")
async def refresh_token(request: Request, response: Response, service: AuthService = Depends()):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token not found")
    
    try:
        user = await service.refresh_access_token(refresh_token)
        service.set_access_token(response, user)
        return {"message": "Token refreshed successfully"}
    except Exception as e:
        raise HTTPException(status_code=401, detail="Invalid refresh token")