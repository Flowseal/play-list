import os
from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie

from models.auth import AuthProvider, User

client: AsyncIOMotorClient = None


async def connect_to_mongo():
    global client

    client = AsyncIOMotorClient(
        f"mongodb://{os.getenv('MONGO_ROOT_USERNAME')}:{os.getenv('MONGO_ROOT_PASSWORD')}@localhost:27017"
    )

    await init_beanie(
        database=client.auth,
        document_models=[AuthProvider, User]
    )


async def close_mongo_connection():
    client.close()