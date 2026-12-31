from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from middlewares import AuthMiddleware, OptionalAuthMiddleware
from models.lists import (
    InviteCreateRequest,
    InviteLinkResponse,
    InviteLinksResponse,
    ItemNotifyCandidatesResponse,
    ItemNotifyRequest,
    ItemNotifyResponse,
    JoinInviteResponse,
    ListCollectionResponse,
    ListCreateRequest,
    ListItemCreateRequest,
    ListItemResponse,
    ListItemsResponse,
    ListItemsQuery,
    SourceType,
    ItemVotesResponse,
    ListMemberResponse,
    ListMembersResponse,
    ListMembershipRequest,
    ListMembershipResponse,
    ListSummaryResponse,
    ListUpdateRequest,
    ListViewRequest,
    ShareUserRequest,
    VoteRequest,
)
from .list_service import ListService

router = APIRouter()


@router.get("/lists/my", response_model=ListCollectionResponse)
async def get_my_lists(
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_my_lists(current_user_id=current_user_id)


@router.post("/lists/membership", response_model=ListMembershipResponse)
async def get_list_membership(
    payload: ListMembershipRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_list_membership(current_user_id, payload.urls)


@router.post("/lists/invites/{token}/join", response_model=JoinInviteResponse)
async def join_list_by_invite(
    token: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.join_by_invite(token=token, current_user_id=current_user_id)


@router.post("/lists/items/{item_id}/vote", response_model=ListItemResponse)
async def vote_for_item(
    item_id: str,
    payload: VoteRequest,
    notification_id: str | None = None,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.set_vote(
        item_id=item_id,
        current_user_id=current_user_id,
        payload=payload,
        notification_id=notification_id,
    )


@router.delete("/lists/items/{item_id}/vote", response_model=ListItemResponse)
async def remove_vote_for_item(
    item_id: str,
    notification_id: str | None = None,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.remove_vote(
        item_id=item_id,
        current_user_id=current_user_id,
        notification_id=notification_id,
    )


@router.post("/lists/items/{item_id}/notify", response_model=ItemNotifyResponse)
async def notify_item_users(
    item_id: str,
    payload: ItemNotifyRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.notify_item(
        item_id=item_id,
        current_user_id=current_user_id,
        payload=payload,
    )


@router.get("/lists/items/{item_id}/notify/candidates", response_model=ItemNotifyCandidatesResponse)
async def get_notify_candidates(
    item_id: str,
    q: str = "",
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_notify_candidates(
        item_id=item_id,
        current_user_id=current_user_id,
        query=q,
    )


@router.get("/lists/items/{item_id}/votes", response_model=ItemVotesResponse)
async def get_item_votes(
    item_id: str,
    notification_id: str | None = None,
    current_user_id: str | None = Depends(OptionalAuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_item_votes(
        item_id=item_id,
        current_user_id=current_user_id,
        notification_id=notification_id,
    )


@router.post("/lists", response_model=ListSummaryResponse)
async def create_list(
    payload: ListCreateRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.create_list(current_user_id=current_user_id, payload=payload)


@router.get("/lists/{list_id}", response_model=ListSummaryResponse)
async def get_list(
    list_id: str,
    current_user_id: str | None = Depends(OptionalAuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_list(list_id=list_id, current_user_id=current_user_id)


@router.patch("/lists/{list_id}", response_model=ListSummaryResponse)
async def update_list(
    list_id: str,
    payload: ListUpdateRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.update_list(
        list_id=list_id,
        current_user_id=current_user_id,
        payload=payload,
    )


@router.delete("/lists/{list_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_list(
    list_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    await service.delete_list(list_id=list_id, current_user_id=current_user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/lists/{list_id}/items", response_model=ListItemResponse)
async def add_list_item(
    list_id: str,
    payload: ListItemCreateRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.add_item(
        list_id=list_id,
        current_user_id=current_user_id,
        payload=payload,
    )


@router.post("/lists/{list_id}/view", status_code=status.HTTP_204_NO_CONTENT)
async def mark_list_viewed(
    list_id: str,
    payload: ListViewRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    await service.mark_list_viewed(list_id, current_user_id, payload)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/lists/{list_id}/items/tags")
async def get_item_tags(
    list_id: str,
    source: SourceType | None = None,
    current_user_id: str | None = Depends(OptionalAuthMiddleware()),
    service: ListService = Depends(),
) -> list[str]:
    return await service.get_item_tags(list_id, current_user_id, source)


@router.get("/lists/{list_id}/items", response_model=ListItemsResponse)
async def get_list_items(
    list_id: str,
    query: Annotated[ListItemsQuery, Query()],
    current_user_id: str | None = Depends(OptionalAuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.get_list_items(
        list_id=list_id,
        query=query,
        current_user_id=current_user_id,
    )


@router.delete("/lists/{list_id}/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_list_item(
    list_id: str,
    item_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    await service.delete_item(
        list_id=list_id,
        item_id=item_id,
        current_user_id=current_user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/lists/{list_id}/shares/users", response_model=ListMemberResponse)
async def share_list_with_user(
    list_id: str,
    payload: ShareUserRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.share_with_user(
        list_id=list_id,
        current_user_id=current_user_id,
        payload=payload,
    )


@router.get("/lists/{list_id}/shares/users", response_model=ListMembersResponse)
async def get_shared_users(
    list_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.list_shared_users(
        list_id=list_id,
        current_user_id=current_user_id,
    )


@router.delete(
    "/lists/{list_id}/shares/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_shared_user(
    list_id: str,
    user_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    await service.remove_shared_user(
        list_id=list_id,
        target_user_id=user_id,
        current_user_id=current_user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/lists/{list_id}/invites", response_model=InviteLinkResponse)
async def create_invite(
    list_id: str,
    payload: InviteCreateRequest,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.create_invite(
        list_id=list_id,
        current_user_id=current_user_id,
        payload=payload,
    )


@router.get("/lists/{list_id}/invites", response_model=InviteLinksResponse)
async def get_invites(
    list_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    return await service.list_invites(
        list_id=list_id,
        current_user_id=current_user_id,
    )


@router.delete(
    "/lists/{list_id}/invites/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_invite(
    list_id: str,
    invite_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: ListService = Depends(),
):
    await service.deactivate_invite(
        list_id=list_id,
        invite_id=invite_id,
        current_user_id=current_user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
