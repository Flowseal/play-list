from models.auth import AuthProvider, User
from datetime import datetime, timezone
from pymongo import ReturnDocument
from models.auth.user import Role
import re


class AuthRepository:
    async def get_available_providers(self) -> list[AuthProvider]:
        return await AuthProvider.find({"is_active": True}).to_list()

    async def get_active_provider_by_name(self, provider_name: str) -> AuthProvider | None:
        return await AuthProvider.find_one(
            AuthProvider.name == provider_name,
            {"is_active": True},
        )

    async def create_user(self, user: User) -> User:
        await user.insert()
        return user

    async def get_user_by_id(self, user_id: str) -> User | None:
        return await User.get(user_id)

    async def get_users_by_ids(self, user_ids: list[str]) -> list[User]:
        users: list[User] = []
        for user_id in set(user_ids):
            user = await self.get_user_by_id(user_id)
            if user:
                users.append(user)
        return users

    async def search_users_by_username(self, query: str, limit: int = 20) -> list[User]:
        normalized_query = query.strip()
        if not normalized_query:
            return []

        escaped_query = re.escape(normalized_query)
        return await User.find(
            {
                "username": {
                    "$regex": escaped_query,
                    "$options": "i",
                }
            }
        ).limit(limit).to_list()

    async def get_user_by_provider_data(
        self, provider_id: str, provider_user_id: str
    ) -> User | None:
        return await User.find_one(
            User.provider_id == provider_id, User.provider_user_id == provider_user_id
        )

    async def create_or_update_user(
        self,
        username: str,
        email: str,
        avatar_url: str,
        provider_id: str,
        provider_user_id: str,
    ) -> User:
        set_fields = {
            "username": username,
            "email": email,
        }

        if avatar_url is not None:
            set_fields["avatar_url"] = avatar_url

        collection = User.get_pymongo_collection()
        updated_doc = await collection.find_one_and_update(
            {
                "provider_id": provider_id,
                "provider_user_id": provider_user_id,
            },
            {
                "$set": set_fields,
                "$setOnInsert": {
                    "provider_id": provider_id,
                    "provider_user_id": provider_user_id,
                    "role": Role.user.value,
                    "suspended": False,
                    "created_at": datetime.now(timezone.utc),
                },
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )

        return await User.get(updated_doc["_id"])
