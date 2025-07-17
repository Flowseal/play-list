import os
from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie

from models.auth import AuthProvider, User

client: AsyncIOMotorClient = None


async def connect_to_mongo():
    global client

    client = AsyncIOMotorClient(os.getenv("MONGO_CONNECTION_STRING"))

    await init_beanie(
        database=client.auth,
        document_models=[AuthProvider, User]
    )

    # TODO: Remove after admin panel creation
    if await AuthProvider.count() == 0:
        await AuthProvider.insert_one(AuthProvider(
            name="new_provider",
            url="https://discord.com",
            image_url="https://discord.com/assets/f9bb9c4af2b9c32a2c5ee0014661546d.png",
            client_id="your_discord_client_id",
            client_secret="your_discord_client_secret",
            redirect_uri=f"{os.getenv('HOST')}/auth/discord/callback",
            is_active=True
        ))


async def close_mongo_connection():
    client.close()