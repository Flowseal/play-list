from fastapi import APIRouter, Request, Response, HTTPException, Depends
from fastapi.responses import RedirectResponse

from .auth_service import AuthService
from models.auth import ProvidersListResponse, UserResponse

router = APIRouter()


@router.get("/auth/providers", response_model=ProvidersListResponse)
async def get_available_providers(service: AuthService = Depends()):
    providers = await service.get_available_providers()
    return ProvidersListResponse(
        providers=[
            {"name": provider.name, "image_url": provider.image_url}
            for provider in providers
        ]
    )


@router.get("/auth/callback")
async def oauth_callback(
    request: Request,
    code: str,
    state: str,
    service: AuthService = Depends(),
):
    user = await service.handle_oauth_callback(code, state, request)
    response = RedirectResponse(url=service.get_post_auth_redirect_url(), status_code=303)
    service.set_auth_tokens(response, user, request=request)
    return response


@router.get("/auth/{provider_name}")
async def oauth_auth(
    provider_name: str, request: Request, service: AuthService = Depends()
):
    auth_url = await service.get_oauth_url(provider_name, request)
    return RedirectResponse(url=auth_url)


@router.post("/auth/refresh", response_model=UserResponse)
async def refresh_token(
    request: Request, response: Response, service: AuthService = Depends()
):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token not found")

    user = await service.validate_refresh_token(refresh_token)
    service.set_access_token(response, user, request=request)
    return UserResponse.model_validate(user)
