from models.social import Follow


class SocialRepository:
    async def get_follow(self, follower_id: str, followee_id: str) -> Follow | None:
        return await Follow.find_one(
            Follow.follower_id == follower_id,
            Follow.followee_id == followee_id,
        )

    async def create_follow(self, follower_id: str, followee_id: str) -> Follow:
        follow = Follow(follower_id=follower_id, followee_id=followee_id)
        await follow.insert()
        return follow

    async def delete_follow(self, follower_id: str, followee_id: str) -> bool:
        follow = await self.get_follow(follower_id=follower_id, followee_id=followee_id)
        if not follow:
            return False
        await follow.delete()
        return True

    async def get_following(self, follower_id: str) -> list[Follow]:
        return await Follow.find(Follow.follower_id == follower_id).to_list()

    async def get_followers(self, followee_id: str) -> list[Follow]:
        return await Follow.find(Follow.followee_id == followee_id).to_list()
