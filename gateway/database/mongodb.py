from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie

from models.auth import AuthProvider, User
from gateway.settings import settings

client: AsyncIOMotorClient = None


async def connect_to_mongo():
    global client
    client = AsyncIOMotorClient(settings.mongo_connection_string)
    
    await init_beanie(
        database=client.auth,
        document_models=[AuthProvider, User]
    )


async def close_mongo_connection():
    client.close()