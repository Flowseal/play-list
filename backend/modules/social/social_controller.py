from fastapi import APIRouter, Depends, Response, status

from middlewares import AuthMiddleware, OptionalAuthMiddleware
from models.lists import ListCollectionResponse
from models.social import FollowResponse, FollowingListResponse, UserProfileResponse
from .social_service import SocialService

router = APIRouter()


@router.get("/profiles/search", response_model=FollowingListResponse)
async def search_users(
    q: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: SocialService = Depends(),
):
    return await service.search_profiles(current_user_id=current_user_id, query=q)


@router.get("/profiles/{user_id}", response_model=UserProfileResponse)
async def get_user_profile(
    user_id: str,
    service: SocialService = Depends(),
):
    return await service.get_profile(user_id=user_id)


@router.get("/profiles/{user_id}/lists", response_model=ListCollectionResponse)
async def get_user_lists(
    user_id: str,
    current_user_id: str | None = Depends(OptionalAuthMiddleware()),
    service: SocialService = Depends(),
):
    return await service.get_profile_lists(
        profile_user_id=user_id,
        viewer_user_id=current_user_id,
    )


@router.post("/follows/{user_id}", response_model=FollowResponse)
async def follow_user(
    user_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: SocialService = Depends(),
):
    return await service.follow_user(
        current_user_id=current_user_id,
        target_user_id=user_id,
    )


@router.delete("/follows/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unfollow_user(
    user_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: SocialService = Depends(),
):
    await service.unfollow_user(
        current_user_id=current_user_id,
        target_user_id=user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/follows/me", response_model=FollowingListResponse)
async def get_my_following(
    current_user_id: str = Depends(AuthMiddleware()),
    service: SocialService = Depends(),
):
    return await service.get_following(current_user_id=current_user_id)
