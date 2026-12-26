import httpx
from fastapi import Response, HTTPException, Depends, Request
from urllib.parse import urlencode, urlparse
from uuid import uuid4
from typing import Dict, Any

from models.auth import User, AuthProvider
from repositories.auth_repository import AuthRepository
from handlers import JWT
from exceptions.auth_exceptions import (
    ProviderNotFoundError,
    InvalidStateError,
    TokenError,
)
from settings import settings
from .providers import resolve_providers

oauth_states: Dict[str, str] = {}


class AuthService:
    def __init__(self, auth_repository: AuthRepository = Depends()):
        self.auth_repository = auth_repository

    def _get_redirect_uri(self, request: Request) -> str:
        configured_backend_url = (settings.vite_backend_url or "").strip()
        if configured_backend_url:
            return f"{configured_backend_url.rstrip('/')}/auth/callback"

        protocol = "http" if self._is_local_request(request) else "https"
        return f"{protocol}://{request.url.netloc}/auth/callback"

    def _is_local_request(self, request: Request) -> bool:
        hostname = request.url.hostname or ""
        return self._is_local_hostname(hostname)

    def _is_local_hostname(self, hostname: str) -> bool:
        normalized = hostname.lower()
        return normalized in {"localhost", "127.0.0.1"} or normalized.endswith(".localhost")

    def _is_local_url(self, url: str) -> bool:
        parsed = urlparse(url)
        return self._is_local_hostname(parsed.hostname or "")

    def _resolve_cookie_options(self, request: Request | None) -> tuple[bool, bool]:
        if request is None:
            return True, settings.cookie_secure

        is_local_request = self._is_local_request(request)
        use_domain = not is_local_request
        secure = settings.cookie_secure and not is_local_request
        return use_domain, secure

    def get_post_auth_redirect_url(self) -> str:
        configured_domain = (settings.domain or "").strip()
        if configured_domain:
            return f"https://{configured_domain}"

        return settings.frontend_url.rstrip("/")

    async def get_available_providers(self) -> list[AuthProvider]:
        providers = resolve_providers(await self.auth_repository.get_providers(), settings)
        return list(providers.values())

    async def get_oauth_url(self, provider_name: str, request: Request) -> str:
        provider = await self._get_provider_by_name(provider_name)
        state = str(uuid4())
        oauth_states[state] = provider_name

        redirect_uri = self._get_redirect_uri(request)

        params = {
            "client_id": provider.client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": provider.scopes,
            "state": state,
        }

        return f"{provider.auth_endpoint}?{urlencode(params)}"

    async def handle_oauth_callback(
        self, code: str, state: str, request: Request
    ) -> User:
        if not code:
            raise HTTPException(
                status_code=400, detail="Authorization code not provided"
            )

        if not state or state not in oauth_states:
            raise InvalidStateError()

        provider_name = oauth_states.pop(state)
        provider = await self._get_provider_by_name(provider_name)

        try:
            access_token = await self._exchange_code_for_token(provider, code, request)
            user_data = await self._get_user_info(provider, access_token)
            return await self._create_or_get_user(provider, user_data)
        except httpx.RequestError:
            raise HTTPException(status_code=503, detail="Request to provider failed on server side")

    async def _get_provider_by_name(self, provider_name: str) -> AuthProvider:
        provider = resolve_providers(await self.auth_repository.get_providers(), settings).get(provider_name)
        if not provider:
            raise ProviderNotFoundError(provider_name)
        return provider

    async def _exchange_code_for_token(
        self, provider: AuthProvider, code: str, request: Request
    ) -> str:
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
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )

            try:
                token_response.raise_for_status()
            except httpx.HTTPStatusError:
                raise HTTPException(
                    status_code=400, detail="Failed to exchange code for token"
                )

            token_json = token_response.json()
            return token_json.get("access_token")

    async def _get_user_info(
        self, provider: AuthProvider, access_token: str
    ) -> Dict[str, Any]:
        async with httpx.AsyncClient() as client:
            headers = {"Authorization": f"Bearer {access_token}"}

            if "twitch" in provider.user_endpoint:
                headers["Client-Id"] = provider.client_id

            user_response = await client.get(provider.user_endpoint, headers=headers)

            if user_response.status_code != 200:
                raise HTTPException(status_code=400, detail="Failed to get user info")

            return user_response.json()

    def _extract_field_by_path(self, data: Dict[str, Any], path: str) -> Any:
        """Extract field value using JSON path notation (e.g., 'data.0.email')"""
        if not path:
            return None

        current = data
        parts = path.split(".")

        try:
            for part in parts:
                if part.isdigit():
                    current = current[int(part)]
                else:
                    current = current[part]
            return current
        except (KeyError, IndexError, TypeError):
            return None

    async def _create_or_get_user(
        self, provider: AuthProvider, user_data: Dict[str, Any]
    ) -> User:
        provider_user_id = self._extract_field_by_path(user_data, provider.id_field)
        username = self._extract_field_by_path(user_data, provider.username_field)
        email = (
            self._extract_field_by_path(user_data, provider.email_field)
            if provider.email_field
            else None
        )
        avatar_url = (
            self._extract_field_by_path(user_data, provider.avatar_field)
            if provider.avatar_field
            else None
        )

        if not provider_user_id:
            raise HTTPException(status_code=400, detail="User ID not found in provider response")

        if not username and provider.name == "discord":
            username = user_data.get("username")
        if not username:
            raise HTTPException(
                status_code=400, detail="Username not found in provider response"
            )

        if "discord" in provider.user_endpoint and avatar_url:
            avatar_url = f"https://cdn.discordapp.com/avatars/{provider_user_id}/{avatar_url}.png"

        return await self.auth_repository.create_or_update_user(
            username=username,
            email=email,
            avatar_url=avatar_url,
            provider_id=str(provider.id) if provider.id else f"env:{provider.name}",
            provider_user_id=str(provider_user_id),
        )

    async def validate_refresh_token(self, refresh_token: str) -> User:
        payload = JWT.decode_token(refresh_token)

        if payload.get("type") != "refresh":
            raise TokenError("Invalid token type")

        user_id = payload.get("user_id")
        user = await self.auth_repository.get_user_by_id(user_id)

        if not user:
            raise TokenError("User not found")

        if user.suspended:
            raise HTTPException(status_code=403, detail="User is suspended")

        return user

    def set_access_token(
        self,
        response: Response,
        user: User,
        request: Request | None = None,
    ):
        use_domain, secure = self._resolve_cookie_options(request)
        JWT.set_access_token_cookie(
            response,
            user,
            use_domain=use_domain,
            secure=secure,
        )

    def set_refresh_token(
        self,
        response: Response,
        user: User,
        request: Request | None = None,
    ):
        use_domain, secure = self._resolve_cookie_options(request)
        JWT.set_refresh_token_cookie(
            response,
            user,
            use_domain=use_domain,
            secure=secure,
        )

    def set_auth_tokens(
        self,
        response: Response,
        user: User,
        request: Request | None = None,
    ):
        self.set_access_token(response, user, request=request)
        self.set_refresh_token(response, user, request=request)
