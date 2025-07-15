import httpx
from urllib.parse import urlencode
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse, RedirectResponse

from .auth_service import AuthService
from models.auth import User

router = APIRouter()
service = AuthService()
_state_store = {}  # CSRF security


@router.get("/discord")
async def discord_auth():
    provider = await service.get_provider_by_name("discord")

    if not provider or not provider.is_active:
        raise HTTPException(status_code=500, detail="Discord auth is not allowed")

    state = str(uuid4())
    _state_store[state] = True

    params = {
        "client_id": provider.client_id,
        "redirect_uri": provider.redirect_uri,
        "response_type": "code",
        "scope": "identify email",
        "state": state
    }
    
    discord_auth_url = f"https://discord.com/api/oauth2/authorize?{urlencode(params)}"
    
    return RedirectResponse(url=discord_auth_url)


@router.get("/discord/callback")
async def discord_callback(code: str, state: str):
    if not code:
        raise HTTPException(status_code=400, detail="Authorization code not provided")
    
    if not state or state not in _state_store:
        raise HTTPException(status_code=400, detail="Invalid or missing state parameter")
    
    del _state_store[state]

    provider = await service.get_provider_by_name("discord")

    try:
        async with httpx.AsyncClient() as client:
            token_data = {
                "client_id": provider.client_id,
                "client_secret": provider.client_secret,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": provider.redirect_uri,
            }
            
            token_response = await client.post(
                "https://discord.com/api/oauth2/token",
                data=token_data,
                headers={"Content-Type": "application/x-www-form-urlencoded"}
            )
            
            if token_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to exchange code for token")
            
            token_json = token_response.json()
            access_token = token_json.get("access_token")
            
            user_response = await client.get(
                "https://discord.com/api/users/@me",
                headers={"Authorization": f"Bearer {access_token}"}
            )
            
            if user_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to get user info")
            
            discord_user = user_response.json()
        
        username=discord_user["username"]
        email=discord_user["email"]
        avatar_url = f"https://cdn.discordapp.com/avatars/{discord_user['id']}/{discord_user['avatar']}.png" if discord_user.get("avatar") else None

        existing_user = await service.get_user_by_provider_data(
            str(provider.id), 
            discord_user["id"]
        )
        
        if existing_user:
            return JSONResponse(content={
                "user": {
                    "id": str(existing_user.id),
                    "username": username,
                    "email": email,
                    "avatar_url": existing_user.avatar_url if avatar_url is None else avatar_url,
                    "created_at": existing_user.created_at.isoformat()
                }
            })
        
        new_user = User(
            username=discord_user["username"],
            email=discord_user.get("email"),
            avatar_url=avatar_url,
            provider_id=str(provider.id),
            provider_user_id=discord_user["id"]
        )
        
        created_user = await service.create_user(new_user)
        
        return JSONResponse(content={
            "user": {
                "id": str(created_user.id),
                "username": created_user.username,
                "email": created_user.email,
                "avatar_url": created_user.avatar_url,
                "created_at": created_user.created_at.isoformat()
            }
        })
        
    except httpx.RequestError as e:
        raise HTTPException(status_code=500, detail=f"Request failed: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Authentication failed: {str(e)}")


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