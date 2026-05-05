import jwt
from datetime import datetime, timedelta, timezone
from fastapi import Response
from typing import Dict, Any

from settings import settings
from models.auth import User
from exceptions.auth_exceptions import TokenError, ExpiredTokenError


class JWT:
    @staticmethod
    def create_payload(
        user: User, token_type: str, expires_delta: timedelta
    ) -> Dict[str, Any]:
        payload = {
            "user_id": str(user.id),
            "exp": datetime.now(timezone.utc) + expires_delta,
            "type": token_type,
        }
        if token_type == "access":
            payload["role"] = user.role.value
        return payload

    @staticmethod
    def create_token(payload: Dict[str, Any]) -> str:
        return jwt.encode(payload, settings.jwt_secret_key, algorithm="HS256")

    @staticmethod
    def decode_token(token: str) -> Dict[str, Any]:
        try:
            payload = jwt.decode(token, settings.jwt_secret_key, algorithms=["HS256"])
            return payload
        except jwt.ExpiredSignatureError:
            raise ExpiredTokenError()
        except jwt.InvalidTokenError:
            raise TokenError()

    @staticmethod
    def set_auth_cookie(
        response: Response,
        name: str,
        token: str,
        max_age: int,
        path: str = "/",
        use_domain: bool = True,
        secure: bool | None = None,
    ):
        domain = f".{settings.domain}" if settings.domain and use_domain else None
        secure_cookie = settings.cookie_secure if secure is None else secure
        response.set_cookie(
            key=name,
            value=token,
            max_age=max_age,
            httponly=True,
            secure=secure_cookie,
            samesite="lax",
            domain=domain,
            path=path,
        )

    @staticmethod
    def create_access_token(user: User) -> str:
        expires_delta = timedelta(minutes=settings.jwt_access_token_expire_minutes)
        payload = JWT.create_payload(user, "access", expires_delta)
        return JWT.create_token(payload)

    @staticmethod
    def create_refresh_token(user: User) -> str:
        expires_delta = timedelta(days=settings.jwt_refresh_token_expire_days)
        payload = JWT.create_payload(user, "refresh", expires_delta)
        return JWT.create_token(payload)

    @staticmethod
    def set_access_token_cookie(
        response: Response,
        user: User,
        use_domain: bool = True,
        secure: bool | None = None,
    ):
        access_token = JWT.create_access_token(user)
        max_age = settings.jwt_access_token_expire_minutes * 60
        JWT.set_auth_cookie(
            response,
            "access_token",
            access_token,
            max_age,
            use_domain=use_domain,
            secure=secure,
        )

    @staticmethod
    def set_refresh_token_cookie(
        response: Response,
        user: User,
        use_domain: bool = True,
        secure: bool | None = None,
    ):
        refresh_token = JWT.create_refresh_token(user)
        max_age = settings.jwt_refresh_token_expire_days * 24 * 60 * 60
        JWT.set_auth_cookie(
            response,
            "refresh_token",
            refresh_token,
            max_age,
            use_domain=use_domain,
            secure=secure,
        )
