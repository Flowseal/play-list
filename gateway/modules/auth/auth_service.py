import os
import jwt
import httpx
from datetime import datetime, timedelta, timezone
from fastapi import Response, HTTPException, Depends, Request
from urllib.parse import urlencode
from uuid import uuid4

from models.auth import User, AuthProvider
from repositories.auth_repository import AuthRepository

oauth_states: dict[str, str] = {}

class AuthService:
    def __init__(self, auth_repository: AuthRepository = Depends()):
        self.auth_repository = auth_repository

    def _get_redirect_uri(self, request: Request) -> str:
        return f"https://{request.url.netloc}/callback"

    async def get_available_providers(self) -> list[AuthProvider]:
        return await self.auth_repository.get_available_providers()

    async def get_oauth_url(self, provider_name: str, request: Request) -> str:
        provider = await AuthProvider.find_one(
            AuthProvider.name == provider_name, 
            AuthProvider.is_active == True
        )
        
        if not provider:
            raise HTTPException(status_code=404, detail=f"Provider {provider_name} not found or inactive")
        
        state = str(uuid4())
        oauth_states[state] = provider_name
        
        redirect_uri = self._get_redirect_uri(request)
        
        params = {
            "client_id": provider.client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": provider.scopes,
            "state": state
        }
        
        auth_url = f"{provider.auth_endpoint}?{urlencode(params)}"
        return auth_url

    async def handle_oauth_callback(self, code: str, state: str, request: Request) -> User:
        if not code:
            raise HTTPException(status_code=400, detail="Authorization code not provided")
        
        if not state or state not in oauth_states:
            raise HTTPException(status_code=400, detail="Invalid or missing state parameter")
        
        provider_name = oauth_states.pop(state)
        
        provider = await AuthProvider.find_one(
            AuthProvider.name == provider_name,
            AuthProvider.is_active == True
        )
        
        if not provider:
            raise HTTPException(status_code=404, detail=f"Provider {provider_name} not found")
        
        try:
            access_token = await self._exchange_code_for_token(provider, code, request)
            user_data = await self._get_user_info(provider, access_token)
            user = await self._create_or_get_user(provider, user_data)
            return user
            
        except httpx.RequestError as e:
            raise HTTPException(status_code=500, detail=f"Request failed: {str(e)}")
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Authentication failed: {str(e)}")

    async def _exchange_code_for_token(self, provider: AuthProvider, code: str, request: Request) -> str:
        async with httpx.AsyncClient() as client:
            token_data = {
                "client_id": provider.client_id,
                "client_secret": provider.client_secret,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": self._get_redirect_uri(request),
            }
            
            token_response = await client.post(
                provider.token_endpoint,
                data=token_data,
                headers={"Content-Type": "application/x-www-form-urlencoded"}
            )
            
            if token_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to exchange code for token")
            
            token_json = token_response.json()
            return token_json.get("access_token")

    async def _get_user_info(self, provider: AuthProvider, access_token: str) -> dict:
        async with httpx.AsyncClient() as client:
            headers = {"Authorization": f"Bearer {access_token}"}
            
            if "twitch" in provider.user_endpoint:
                headers["Client-Id"] = provider.client_id
            
            user_response = await client.get(provider.user_endpoint, headers=headers)
            
            if user_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to get user info")
            
            return user_response.json()

    def _extract_field_by_path(self, data: dict, path: str) -> any:
        """Extract field value using JSON path notation (e.g., 'data.0.email')"""
        if not path:
            return None
        
        current = data
        parts = path.split('.')
        
        try:
            for part in parts:
                if part.isdigit():
                    current = current[int(part)]
                else:
                    current = current[part]
            return current
        except (KeyError, IndexError, TypeError):
            return None

    async def _create_or_get_user(self, provider: AuthProvider, user_data: dict) -> User:
        provider_user_id = self._extract_field_by_path(user_data, provider.id_field)
        username = self._extract_field_by_path(user_data, provider.username_field)
        email = self._extract_field_by_path(user_data, provider.email_field) if provider.email_field else None
        avatar_url = self._extract_field_by_path(user_data, provider.avatar_field) if provider.avatar_field else None
        
        if not username:
            raise HTTPException(status_code=400, detail="Username not found in provider response")
        
        if "discord" in provider.user_endpoint and avatar_url:
            avatar_url = f"https://cdn.discordapp.com/avatars/{provider_user_id}/{avatar_url}.png"
        
        return await self.auth_repository.create_or_update_user(
            username=username,
            email=email,
            avatar_url=avatar_url,
            provider_id=str(provider.id),
            provider_user_id=str(provider_user_id or "")
        )
    
    def _create_jwt_payload(self, user: User, token_type: str, expires_delta: timedelta) -> dict:
        payload = {
            "user_id": str(user.id),
            "exp": datetime.now(timezone.utc) + expires_delta,
            "type": token_type
        }
        if token_type == "access":
            payload["role"] = user.role.value
        return payload
    
    def _create_jwt_token(self, payload: dict) -> str:
        secret_key = os.getenv("JWT_SECRET_KEY")
        return jwt.encode(payload, secret_key, algorithm="HS256")
    
    def _set_auth_cookie(self, response: Response, name: str, token: str, max_age: int, path: str = "/"):
        response.set_cookie(
            key=name,
            value=token,
            max_age=max_age,
            httponly=True,
            secure=True,
            samesite="lax",
            domain=f'.{os.getenv("DOMAIN")}',
            path=path
        )

    async def validate_refresh_token(self, refresh_token: str) -> User:
        try:
            secret_key = os.getenv("JWT_SECRET_KEY")
            payload = jwt.decode(refresh_token, secret_key, algorithms=["HS256"])
            
            if payload.get("type") != "refresh":
                raise jwt.InvalidTokenError("Invalid token type")
            
            user_id = payload.get("user_id")
            user = await self.auth_repository.get_user_by_id(user_id)
            
            if not user:
                raise jwt.InvalidTokenError("User not found")
            
            if user.suspended:
                raise HTTPException(status_code=403, detail="User is suspended")
            
            return user
        except jwt.ExpiredSignatureError:
            raise jwt.InvalidTokenError("Token has expired")
        except jwt.InvalidTokenError:
            raise jwt.InvalidTokenError("Invalid token")

    def set_access_token(self, response: Response, user: User):
        access_payload = self._create_jwt_payload(user, "access", timedelta(minutes=15))
        access_token = self._create_jwt_token(access_payload)
        self._set_auth_cookie(response, "access_token", access_token, 15 * 60)

    def set_refresh_token(self, response: Response, user: User):
        refresh_payload = self._create_jwt_payload(user, "refresh", timedelta(days=30))
        refresh_token = self._create_jwt_token(refresh_payload)
        self._set_auth_cookie(response, "refresh_token", refresh_token, 30 * 24 * 60 * 60)