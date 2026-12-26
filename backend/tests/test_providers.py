"""Exercise the provider overlay and OAuth flow without contacting external services."""
import os
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
from beanie import init_beanie
from fastapi import Request
from pydantic import SecretStr
from pymongo import AsyncMongoClient

from main import app
from models.auth import AuthProvider, User
from modules.auth.auth_service import AuthService
from repositories.auth_repository import AuthRepository
from settings import settings


@unittest.skipUnless(os.getenv("TEST_MONGO_URI"), "Set TEST_MONGO_URI for MongoDB integration tests")
class ProviderTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        mongo = AsyncMongoClient(os.environ["TEST_MONGO_URI"])
        db = mongo[f"test_providers_{uuid4().hex}"]
        self.addAsyncCleanup(mongo.close)
        self.addAsyncCleanup(mongo.drop_database, db.name)
        await init_beanie(database=db, document_models=[AuthProvider, User])
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.config = settings.model_copy(update={
            "oidc_discord_enabled": None, "oidc_twitch_enabled": None,
            "oidc_discord_client_id": "discord-app", "oidc_twitch_client_id": "twitch-app",
            "oidc_discord_secret": SecretStr("test-secret"), "oidc_twitch_secret": SecretStr("test-secret"),
            "vite_backend_url": "https://example.org/api",
        })
        override = patch("modules.auth.auth_service.settings", self.config)
        override.start()
        self.addCleanup(override.stop)
        self.service = AuthService(auth_repository=AuthRepository())
        self.request = Request({"type": "http", "headers": []})

    async def test_existing_providers_and_identity_survive_overrides(self):
        for name in ("custom", "discord"):
            stored = await AuthProvider(
                name=name, image_url="", client_id="db", client_secret="db-secret",
                auth_endpoint="https://example.org/login", token_endpoint="https://example.org/token",
                user_endpoint="https://example.org/user", scopes="identify", id_field="id",
                username_field="username",
            ).insert()
        existing = await User(provider_id=str(stored.id), provider_user_id="123", username="Alex").insert()
        self.assertEqual((await self.service._get_provider_by_name("discord")).client_id, "db")
        self.config.oidc_discord_enabled = True
        self.config.oidc_twitch_enabled = True
        response = await self.client.get("/auth/providers")
        self.assertEqual(sorted(p["name"] for p in response.json()["providers"]), ["custom", "discord", "twitch"])
        self.assertNotIn("secret", response.text)
        self.assertNotIn("client_id", response.text)
        provider = await self.service._get_provider_by_name("discord")
        self.assertEqual(provider.client_id, "discord-app")
        user = await self.service._create_or_get_user(provider, {
            "id": "123", "username": "alex", "global_name": None, "avatar": "icon",
        })
        self.assertEqual(user.id, existing.id)
        self.assertEqual(user.avatar_url, "https://cdn.discordapp.com/avatars/123/icon.png")
        self.assertEqual((await AuthProvider.get(stored.id)).client_secret, "db-secret")
        self.assertEqual(await AuthProvider.count(), 2)
        self.config.oidc_discord_enabled = False
        self.assertEqual((await self.client.get("/auth/discord")).status_code, 404)
        self.config.oidc_twitch_secret = SecretStr("")
        with self.assertLogs("modules.auth.providers", level="WARNING"):
            self.assertEqual((await self.client.get("/auth/twitch")).status_code, 404)

    async def test_env_only_login_and_callback(self):
        self.config.oidc_discord_enabled = True
        self.config.oidc_twitch_enabled = True
        for name, scope, host in [("twitch", "user:read:email", "id.twitch.tv"), ("discord", "identify email", "discord.com")]:
            auth = urlsplit(await self.service.get_oauth_url(name, self.request))
            query = parse_qs(auth.query)
            self.assertEqual(auth.hostname, host)
            self.assertEqual(query["scope"], [scope])
            self.assertEqual(query["client_id"], [name + "-app"])
            self.assertEqual(query["redirect_uri"], ["https://example.org/api/auth/callback"])

            def respond(request):
                if request.method == "POST":
                    self.assertEqual(request.url.host, host)
                    self.assertEqual(parse_qs(request.content.decode())["client_secret"], ["test-secret"])
                    return httpx.Response(200, json={"access_token": "test-token"})
                self.assertEqual(request.headers["Authorization"], "Bearer test-token")
                if name == "twitch":
                    self.assertEqual(request.headers["Client-Id"], "twitch-app")
                    return httpx.Response(200, json={"data": [{"id": "42", "display_name": "Alex"}]})
                return httpx.Response(200, json={"id": "42", "global_name": "Alex"})

            client = httpx.AsyncClient
            with patch("modules.auth.auth_service.httpx.AsyncClient",
                       side_effect=lambda: client(transport=httpx.MockTransport(respond))):
                user = await self.service.handle_oauth_callback("code", query["state"][0], self.request)
            self.assertEqual(user.provider_id, "env:" + name)
            self.assertEqual(user.username, "Alex")
        self.assertEqual(await User.count(), 2)
        self.assertEqual(await AuthProvider.count(), 0)
