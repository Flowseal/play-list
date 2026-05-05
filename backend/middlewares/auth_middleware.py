from fastapi import Request

from models.auth import Role
from handlers import JWT
from exceptions.auth_exceptions import AuthenticationError, AuthorizationError


class AuthMiddleware:
    def __init__(self, role: Role = None):
        self.role = role

    async def __call__(self, request: Request) -> str:
        access_token = request.cookies.get("access_token")

        if not access_token:
            raise AuthenticationError("User not authenticated")

        payload = JWT.decode_token(access_token)

        if payload.get("type") != "access":
            raise AuthenticationError("Invalid token type")

        if self.role is not None and payload.get("role") != self.role.value:
            raise AuthorizationError()

        return payload.get("user_id")


class OptionalAuthMiddleware:
    async def __call__(self, request: Request) -> str | None:
        access_token = request.cookies.get("access_token")
        if not access_token:
            return None

        try:
            payload = JWT.decode_token(access_token)
        except Exception:
            return None

        if payload.get("type") != "access":
            return None

        return payload.get("user_id")
