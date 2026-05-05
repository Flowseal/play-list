from bson import ObjectId
from pydantic_core import ValidationError
from fastapi.encoders import jsonable_encoder
from starlette.requests import Request
from starlette.responses import JSONResponse


async def validation_error_handler(_: Request, exc: ValidationError) -> JSONResponse:
    """Personalize response when ValidationError"""
    payload = {"error": "Validation Error", "errors": exc.errors()}
    return JSONResponse(
        jsonable_encoder(payload, custom_encoder={ObjectId: str}),
        status_code=422,
    )
