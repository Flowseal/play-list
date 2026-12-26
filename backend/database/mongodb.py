from pymongo import AsyncMongoClient
from beanie import init_beanie

from models.auth import AuthProvider, User
from models.lists import ItemVote, ListInviteLink, ListItem, ListItemMetadata, ListMember, ListView, UserList
from models.notifications import Notification
from models.social import Follow
from settings import settings

client: AsyncMongoClient | None = None


async def connect_to_mongo():
    global client
    client = AsyncMongoClient(
        f"mongodb://{settings.mongo_root_username}:{settings.mongo_root_password}@{settings.mongo_host}:{settings.mongo_port}"
    )

    await init_beanie(
        database=client.data,
        document_models=[
            AuthProvider,
            User,
            UserList,
            ListMember,
            ListView,
            ListItem,
            ListItemMetadata,
            ListInviteLink,
            ItemVote,
            Follow,
            Notification,
        ],
    )


async def close_mongo_connection():
    if client is not None:
        await client.close()
