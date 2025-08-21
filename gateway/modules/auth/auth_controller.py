from fastapi import APIRouter, Request, Response, HTTPException, Depends
from fastapi.responses import JSONResponse, RedirectResponse

from .auth_service import AuthService

router = APIRouter()


@router.get("/providers")
async def get_available_providers(service: AuthService = Depends()):
    providers = await service.get_available_providers()
    return JSONResponse(content={
        "providers": [
            {
                "name": provider.name,
                "image_url": provider.image_url
            }
            for provider in providers
        ]
    })


@router.get("/auth/{provider_name}")
async def oauth_auth(provider_name: str, request: Request, service: AuthService = Depends()):
    auth_url = await service.get_oauth_url(provider_name, request)
    return RedirectResponse(url=auth_url)


@router.get("/callback")
async def oauth_callback(
    response: Response, 
    request: Request,
    code: str, 
    state: str,
    service: AuthService = Depends()
):
    user = await service.handle_oauth_callback(code, state, request)
    service.set_access_token(response, user)
    service.set_refresh_token(response, user)
    
    return user.model_dump(mode="json")


@router.post("/refresh")
async def refresh_token(request: Request, response: Response, service: AuthService = Depends()):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token not found")
    
    user = await service.validate_refresh_token(refresh_token)
    service.set_access_token(response, user)
    
    return user.model_dump(mode="json")