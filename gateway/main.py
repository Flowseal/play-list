import os
from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic_core import ValidationError
from colorama import init as colorama_init
from contextlib import asynccontextmanager

from handlers import http_error_handler, validation_error_handler
from database.mongodb import connect_to_mongo, close_mongo_connection
from modules.auth import auth_controller


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await connect_to_mongo()
    yield
    # Shutdown
    await close_mongo_connection()


def get_application() -> FastAPI:
    application = FastAPI(lifespan=lifespan)

    application.include_router(auth_controller.router)

    application.add_exception_handler(HTTPException, http_error_handler)
    application.add_exception_handler(ValidationError, validation_error_handler)

    origins = [
        "http://localhost:5173",
        "http://localhost:8080",
    ]

    if os.getenv("DOMAIN"):
        origins.extend([
            f"https://{os.getenv('DOMAIN')}",
            f"https://*.{os.getenv('DOMAIN')}"
        ])
    
    application.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    return application


## Force colorama init for WinOS
colorama_init()

app = get_application()