from models.auth import AuthProvider, User

class AuthRepository:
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