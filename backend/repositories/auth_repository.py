from models.auth import AuthProvider, User


class AuthRepository:
    async def get_available_providers(self) -> list[AuthProvider]:
        return await AuthProvider.find(AuthProvider.is_active).to_list()

    async def get_active_provider_by_name(self, provider_name: str) -> AuthProvider | None:
        return await AuthProvider.find_one(
            AuthProvider.name == provider_name,
            AuthProvider.is_active,
        )

    async def create_user(self, user: User) -> User:
        await user.insert()
        return user

    async def get_user_by_id(self, user_id: str) -> User | None:
        return await User.get(user_id)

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
        existing_user = await self.get_user_by_provider_data(
            provider_id, provider_user_id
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
            provider_id=provider_id,
            provider_user_id=provider_user_id,
        )

        return await self.create_user(new_user)
