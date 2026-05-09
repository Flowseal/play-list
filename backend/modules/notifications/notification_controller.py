from fastapi import APIRouter, Depends, Response, status

from middlewares import AuthMiddleware
from models.notifications import NotificationCollectionResponse
from .notification_service import NotificationService

router = APIRouter()


@router.get("/notifications", response_model=NotificationCollectionResponse)
async def get_notifications(
    current_user_id: str = Depends(AuthMiddleware()),
    service: NotificationService = Depends(),
):
    return await service.get_notifications(current_user_id=current_user_id)


@router.post("/notifications/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_notification_as_read(
    notification_id: str,
    current_user_id: str = Depends(AuthMiddleware()),
    service: NotificationService = Depends(),
):
    await service.mark_notification_as_read(
        notification_id=notification_id,
        current_user_id=current_user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
