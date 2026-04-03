from pymongo import AsyncMongoClient
from beanie import init_beanie

from models.auth import AuthProvider, User
from settings import settings

client: AsyncMongoClient | None = None


async def connect_to_mongo():
    global client
    client = AsyncMongoClient(
        f"mongodb://{settings.mongo_root_username}:{settings.mongo_root_password}@{settings.mongo_host}:{settings.mongo_port}"
    )

    await init_beanie(database=client.auth, document_models=[AuthProvider, User])


async def close_mongo_connection():
    if client is not None:
        await client.close()
