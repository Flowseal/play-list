from fastapi import Depends, HTTPException

from models.lists import ListCollectionResponse
from models.social import FollowResponse, FollowingListResponse, UserProfileResponse
from repositories.auth_repository import AuthRepository
from repositories.list_repository import ListRepository
from repositories.social_repository import SocialRepository


class SocialService:
    def __init__(
        self,
        social_repository: SocialRepository = Depends(),
        auth_repository: AuthRepository = Depends(),
        list_repository: ListRepository = Depends(),
    ):
        self.social_repository = social_repository
        self.auth_repository = auth_repository
        self.list_repository = list_repository

    async def get_profile(self, user_id: str) -> UserProfileResponse:
        user = await self.auth_repository.get_user_by_id(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        return UserProfileResponse(
            id=str(user.id),
            username=user.username,
            avatar_url=user.avatar_url,
            created_at=user.created_at,
            role=user.role
        )

    async def get_profile_lists(
        self,
        profile_user_id: str,
        viewer_user_id: str | None,
    ) -> ListCollectionResponse:
        profile_user = await self.auth_repository.get_user_by_id(profile_user_id)
        if not profile_user:
            raise HTTPException(status_code=404, detail="User not found")

        owned_lists = await self.list_repository.get_owned_lists(profile_user_id)
        viewer_memberships = (
            await self.list_repository.get_user_memberships(viewer_user_id)
            if viewer_user_id and profile_user_id != viewer_user_id else []
        )
        membership_map = {member.list_id: member for member in viewer_memberships}

        visible = []
        for user_list in owned_lists:
            membership = membership_map.get(str(user_list.id))
            if profile_user_id == viewer_user_id:
                visible.append((user_list, True, True))
            elif membership:
                visible.append((user_list, membership.can_add, membership.can_remove))
            elif user_list.is_public:
                visible.append((user_list, False, False))

        return ListCollectionResponse(lists=await self.list_repository.get_summaries(visible, viewer_user_id))

    async def follow_user(
        self,
        current_user_id: str,
        target_user_id: str,
    ) -> FollowResponse:
        if current_user_id == target_user_id:
            raise HTTPException(status_code=400, detail="Cannot follow yourself")

        target_user = await self.auth_repository.get_user_by_id(target_user_id)
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found")

        existing_follow = await self.social_repository.get_follow(
            follower_id=current_user_id,
            followee_id=target_user_id,
        )
        if existing_follow:
            return FollowResponse(
                id=str(existing_follow.id),
                follower_id=existing_follow.follower_id,
                followee_id=existing_follow.followee_id,
                created_at=existing_follow.created_at,
            )

        follow = await self.social_repository.create_follow(
            follower_id=current_user_id,
            followee_id=target_user_id,
        )
        return FollowResponse(
            id=str(follow.id),
            follower_id=follow.follower_id,
            followee_id=follow.followee_id,
            created_at=follow.created_at,
        )

    async def unfollow_user(self, current_user_id: str, target_user_id: str) -> None:
        deleted = await self.social_repository.delete_follow(
            follower_id=current_user_id,
            followee_id=target_user_id,
        )
        if not deleted:
            raise HTTPException(status_code=404, detail="Follow relation not found")

    async def get_following(self, current_user_id: str) -> FollowingListResponse:
        followings = await self.social_repository.get_following(current_user_id)
        followee_ids = [follow.followee_id for follow in followings]
        users = await self.auth_repository.get_users_by_ids(followee_ids)

        users_map = {str(user.id): user for user in users}
        ordered_users: list[UserProfileResponse] = []

        for follow in followings:
            user = users_map.get(follow.followee_id)
            if user:
                ordered_users.append(
                    UserProfileResponse(
                        id=str(user.id),
                        username=user.username,
                        avatar_url=user.avatar_url,
                        created_at=user.created_at,
                        role=user.role
                    )
                )

        return FollowingListResponse(users=ordered_users)

    async def search_profiles(
        self,
        current_user_id: str,
        query: str,
    ) -> FollowingListResponse:
        users = await self.auth_repository.search_users_by_username(query)

        result_users = [
            UserProfileResponse(
                id=str(user.id),
                username=user.username,
                avatar_url=user.avatar_url,
                created_at=user.created_at,
                role=user.role
            )
            for user in users
            if str(user.id) != current_user_id
        ]

        return FollowingListResponse(users=result_users)
