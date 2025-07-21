import os
import jwt
from datetime import datetime, timedelta, timezone
from fastapi import Response

from models.auth import AuthProvider, User

class AuthService:
    async def get_available_providers(self) -> list[AuthProvider]:
        return await AuthProvider.find(AuthProvider.is_active == True).to_list()
    
    async def create_user(self, user: User) -> User:
        await user.insert()
        return user
    
    async def get_user_by_id(self, user_id: str) -> User | None:
        return await User.get(user_id)
    
    async def get_user_by_provider_data(self, provider_id: str, provider_user_id: str) -> User | None:
        return await User.find_one(
            User.provider_id == provider_id,
            User.provider_user_id == provider_user_id
        )
    
    def _create_jwt_payload(self, user: User, token_type: str, expires_delta: timedelta) -> dict:
        payload = {
            "user_id": user.id,
            "exp": datetime.now(timezone.utc) + expires_delta,
            "type": token_type
        }
        if token_type == "access":
            payload["role"] = user.role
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
            domain=".flowseal.ru",
            path=path
        )

    def set_access_token(self, response: Response, user: User):
        access_payload = self._create_jwt_payload(user, "access", timedelta(minutes=15))
        access_token = self._create_jwt_token(access_payload)
        self._set_auth_cookie(response, "access_token", access_token, 15 * 60)

    def set_refresh_token(self, response: Response, user: User):
        refresh_payload = self._create_jwt_payload(user, "refresh", timedelta(days=30))
        refresh_token = self._create_jwt_token(refresh_payload)
        self._set_auth_cookie(response, "refresh_token", refresh_token, 30 * 24 * 60 * 60)

    async def refresh_access_token(self, refresh_token: str) -> User:
        try:
            secret_key = os.getenv("JWT_SECRET_KEY")
            payload = jwt.decode(refresh_token, secret_key, algorithms=["HS256"])
            
            if payload.get("type") != "refresh":
                raise jwt.InvalidTokenError("Invalid token type")
            
            user_id = payload.get("user_id")
            user = await self.get_user_by_id(user_id)
            
            if not user:
                raise jwt.InvalidTokenError("User not found")
            
            return user
        except jwt.ExpiredSignatureError:
            raise jwt.InvalidTokenError("Token has expired")
        except jwt.InvalidTokenError:
            raise jwt.InvalidTokenError("Invalid token")