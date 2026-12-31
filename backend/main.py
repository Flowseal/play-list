from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic_core import ValidationError
from colorama import init as colorama_init
from contextlib import asynccontextmanager

from handlers import http_error_handler, validation_error_handler
from database.mongodb import connect_to_mongo, close_mongo_connection
from modules.auth import auth_controller
from modules.lists import list_controller
from modules.lists.list_item_metadata_reparse_queue import get_list_item_metadata_reparse_queue
from modules.notifications import notification_controller
from modules.search import controller as search_controller
from modules.search.client import create_client
from modules.social import social_controller
from settings import settings


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    reparse_queue = get_list_item_metadata_reparse_queue()
    await reparse_queue.start()
    try:
        async with create_client() as client:
            app.state.search_client = client
            yield
    finally:
        await reparse_queue.stop()
        await close_mongo_connection()


def get_application() -> FastAPI:
    application = FastAPI(lifespan=lifespan)

    application.include_router(auth_controller.router)
    application.include_router(list_controller.router)
    application.include_router(search_controller.router)
    application.include_router(notification_controller.router)
    application.include_router(social_controller.router)

    application.add_exception_handler(HTTPException, http_error_handler)
    application.add_exception_handler(ValidationError, validation_error_handler)

    origins = settings.cors_origins.copy()

    if settings.domain:
        origins.extend([f"https://{settings.domain}"])

    application.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    return application


# Force colorama init for WinOS
colorama_init()

app = get_application()
