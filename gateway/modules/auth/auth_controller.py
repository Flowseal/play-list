from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse, RedirectResponse

from .auth_service import AuthService
from models.auth import User

router = APIRouter()
service = AuthService()


@router.get("/discord")
async def discord_auth():
    discord_auth_url = await service.initiate_discord_auth()
    return RedirectResponse(url=discord_auth_url)


@router.get("/discord/callback")
async def discord_callback(code: str, state: str):
    user = await service.handle_discord_callback(code, state)
    
    return JSONResponse(content={
        "user": {
            "id": str(user.id),
            "username": user.username,
            "email": user.email,
            "avatar_url": user.avatar_url,
            "created_at": user.created_at.isoformat()
        }
    })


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