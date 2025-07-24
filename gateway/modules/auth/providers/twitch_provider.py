import httpx
from urllib.parse import urlencode
from uuid import uuid4
from fastapi import HTTPException, Depends

from models.auth import AuthProvider, Provider, User
from repositories.auth_repository import AuthRepository

states: list[str] = []


class TwitchProvider:
    def __init__(self, auth_repository: AuthRepository = Depends()):
        self.auth_repository = auth_repository

    async def get_auth_url(self) -> str:
        provider = await AuthProvider.find_one(AuthProvider.name == Provider.TWITCH)
        
        if not provider or not provider.is_active:
            raise HTTPException(status_code=500, detail="Twitch auth is not allowed")
        
        state = str(uuid4())
        states.append(state)
        
        params = {
            "client_id": provider.client_id,
            "redirect_uri": provider.redirect_uri,
            "response_type": "code",
            "scope": "user:read:email",
            "state": state
        }
        
        twitch_auth_url = f"https://id.twitch.tv/oauth2/authorize?{urlencode(params)}"
        return twitch_auth_url

    async def handle_callback(self, code: str, state: str = "") -> User:
        if not code:
            raise HTTPException(status_code=400, detail="Authorization code not provided")
        
        if not state or state not in states:
            raise HTTPException(status_code=400, detail="Invalid or missing state parameter")
        
        states.remove(state)
        
        provider = await AuthProvider.find_one(AuthProvider.name == Provider.TWITCH)
        
        try:
            access_token = await self._exchange_code_for_token(provider, code)
            twitch_user = await self._get_user_info(access_token)
            user = await self._create_or_get_user(provider, twitch_user)
            return user
            
        except httpx.RequestError as e:
            raise HTTPException(status_code=500, detail=f"Request failed: {str(e)}")
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Authentication failed: {str(e)}")
        
    
    async def _exchange_code_for_token(self, provider: AuthProvider, code: str) -> str:
        async with httpx.AsyncClient() as client:
            token_data = {
                "client_id": provider.client_id,
                "client_secret": provider.client_secret,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": provider.redirect_uri,
            }
            
            token_response = await client.post(
                "https://id.twitch.tv/oauth2/token",
                data=token_data,
                headers={"Content-Type": "application/x-www-form-urlencoded"}
            )
            
            if token_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to exchange code for token")
            
            token_json = token_response.json()
            return token_json.get("access_token")
    
    async def _get_user_info(self, access_token: str) -> dict:
        async with httpx.AsyncClient() as client:
            user_response = await client.get(
                "https://api.twitch.tv/helix/users",
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Client-Id": (await AuthProvider.find_one(AuthProvider.name == Provider.TWITCH)).client_id
                }
            )
            
            if user_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to get user info")
            
            user_data = user_response.json()
            if not user_data.get("data"):
                raise HTTPException(status_code=400, detail="No user data returned from Twitch")
            
            return user_data["data"][0]
    
    async def _create_or_get_user(self, provider: AuthProvider, twitch_user: dict) -> User:
        username = twitch_user["display_name"] or twitch_user["login"]
        email = twitch_user.get("email")
        avatar_url = twitch_user.get("profile_image_url")
        
        existing_user = await self.auth_repository.get_user_by_provider_data(
            str(provider.id), 
            twitch_user["id"]
        )
        
        if existing_user:
            existing_user.avatar_url = avatar_url or existing_user.avatar_url
            existing_user.username = username
            existing_user.email = email
            await existing_user.save()
            return existing_user
        
        new_user = User(
            username=username,
            email=email,
            avatar_url=avatar_url,
            provider_id=str(provider.id),
            provider_user_id=twitch_user["id"]
        )
        
        return await self.auth_repository.create_user(new_user)