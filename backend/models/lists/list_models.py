from enum import Enum
from datetime import datetime, timezone
from typing import Annotated, Literal, Optional

from beanie import Document, PydanticObjectId
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, IndexModel


class ListItemVoteType(str, Enum):
    like = "like"
    dislike = "dislike"


class UserList(Document):
    name: str
    owner_id: str
    is_public: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "lists"
        indexes = [
            IndexModel([("owner_id", ASCENDING)]),
        ]


class ListMember(Document):
    list_id: str
    user_id: str
    can_add: bool = True
    can_remove: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "list_members"
        indexes = [
            IndexModel([("list_id", ASCENDING)]),
            IndexModel([("user_id", ASCENDING)]),
            IndexModel(
                [("list_id", ASCENDING), ("user_id", ASCENDING)],
                unique=True,
                name="uq_list_member",
            ),
        ]


class ListView(Document):
    user_id: str
    list_id: str
    last_seen_item_id: PydanticObjectId

    class Settings:
        name = "list_views"
        indexes = [
            IndexModel(
                [("user_id", ASCENDING), ("list_id", ASCENDING)],
                unique=True,
                name="uq_user_list_view",
            ),
            IndexModel([("list_id", ASCENDING)]),
        ]


class ListViewRequest(BaseModel):
    # A null id records a visit to an empty list.
    item_id: PydanticObjectId | None


class ListItem(Document):
    list_id: str
    url: str
    source_key: str | None = None
    added_by_user_id: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "list_items"
        indexes = [
            IndexModel([("list_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)]),
            IndexModel([("list_id", ASCENDING), ("_id", ASCENDING)]),
            # Older records only have URLs, including occasional duplicates. Enforce
            # uniqueness on new writes without requiring a destructive migration.
            IndexModel(
                [("list_id", ASCENDING), ("source_key", ASCENDING)],
                unique=True,
                partialFilterExpression={"source_key": {"$type": "string"}},
                name="uq_list_item_source",
            ),
            IndexModel([("list_id", ASCENDING), ("url", ASCENDING)]),
        ]


class ListItemMetadata(Document):
    item_id: str
    normalized_url: Optional[str] = None
    name: Optional[str] = None
    source_type: str
    description: str
    tags: list[str] = Field(default_factory=list)
    images: list[str] = Field(default_factory=list)
    background_img: Optional[str] = None
    steam_reviews_percent: Optional[int] = None
    modpack_downloads: Optional[int] = None
    modpack_minecraft_version: Optional[str] = None
    last_parsed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "list_item_metadata"
        indexes = [
            IndexModel([("item_id", ASCENDING)], unique=True, name="uq_list_item_metadata_item"),
            IndexModel([("last_parsed_at", ASCENDING)]),
        ]


class ListInviteLink(Document):
    list_id: str
    token: str
    created_by_user_id: str
    can_add: bool = True
    can_remove: bool = False
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    revoked_at: Optional[datetime] = None

    class Settings:
        name = "list_invite_links"
        indexes = [
            IndexModel([("list_id", ASCENDING)]),
            IndexModel(
                [("token", ASCENDING)],
                unique=True,
                name="uq_list_invite_token",
            ),
        ]


class ItemVote(Document):
    item_id: str
    user_id: str
    vote_type: ListItemVoteType
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "item_votes"
        indexes = [
            IndexModel([("item_id", ASCENDING)]),
            IndexModel(
                [("item_id", ASCENDING), ("user_id", ASCENDING)],
                unique=True,
                name="uq_item_vote",
            ),
        ]


class ListCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    is_public: bool = False


class ListUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    is_public: Optional[bool] = None


class ShareUserRequest(BaseModel):
    user_id: str
    can_add: bool = True
    can_remove: bool = False


class InviteCreateRequest(BaseModel):
    can_add: bool = True
    can_remove: bool = False


class ListItemCreateRequest(BaseModel):
    url: str


class ListMembershipRequest(BaseModel):
    urls: list[Annotated[str, Field(min_length=1, max_length=2048)]] = Field(max_length=100)


class ListMembershipResponse(BaseModel):
    lists_by_url: dict[str, list[str]]


class VoteRequest(BaseModel):
    vote_type: ListItemVoteType


class ItemNotifyRequest(BaseModel):
    mode: Literal["all", "selected"] = "all"
    recipient_user_ids: list[str] = Field(default_factory=list)


class ItemNotifyResponse(BaseModel):
    sent_count: int


class ListSummaryResponse(BaseModel):
    id: str
    name: str
    owner_id: str
    is_public: bool
    created_at: datetime
    updated_at: datetime
    items_count: int = 0
    new_items_count: int = 0
    last_seen_item_id: str | None = None
    source_counts: dict[str, int] = Field(default_factory=dict)
    can_add: bool = False
    can_remove: bool = False

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class ListCollectionResponse(BaseModel):
    lists: list[ListSummaryResponse]


class ListMemberResponse(BaseModel):
    id: str
    list_id: str
    user_id: str
    can_add: bool
    can_remove: bool
    created_at: datetime

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class ListMembersResponse(BaseModel):
    members: list[ListMemberResponse]


class ListItemMetadataResponse(BaseModel):
    name: str
    source_type: str
    description: str
    tags: list[str] = Field(default_factory=list)
    images: list[str] = Field(default_factory=list)
    background_img: Optional[str] = None
    steam_reviews_percent: Optional[int] = None
    modpack_downloads: Optional[int] = None
    modpack_minecraft_version: Optional[str] = None
    last_parsed_at: datetime


class ListItemResponse(BaseModel):
    id: str
    list_id: str
    url: str
    added_by_user_id: str
    created_at: datetime
    likes: int = 0
    dislikes: int = 0
    current_vote: Optional[ListItemVoteType] = None
    metadata: Optional[ListItemMetadataResponse] = None

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


SourceType = Literal["steam", "modpack", "other"]
Tag = Annotated[str, Field(min_length=1, max_length=256, pattern=r"^[^\x00]+$")]


class ListItemsQuery(BaseModel):
    page: int = Field(default=1, ge=1, le=10_000_000)
    page_size: int = Field(default=12, ge=1, le=50)
    sort: Literal["date_added", "likes", "rating"] = "date_added"
    source: SourceType | None = None
    player: list[Tag] = Field(default_factory=list)
    genre: list[Tag] = Field(default_factory=list)
    player_mode: Literal["and", "or"] = "or"
    genre_mode: Literal["and", "or"] = "or"


class ListItemsResponse(BaseModel):
    items: list[ListItemResponse]
    total: int
    page: int
    page_size: int


class VoteUserResponse(BaseModel):
    id: str
    username: str
    avatar_url: Optional[str] = None

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class ItemVotesResponse(BaseModel):
    likes: list[VoteUserResponse]
    dislikes: list[VoteUserResponse]


class ItemNotifyCandidatesResponse(BaseModel):
    suggested_users: list[VoteUserResponse]
    users: list[VoteUserResponse]


class InviteLinkResponse(BaseModel):
    id: str
    list_id: str
    token: str
    can_add: bool
    can_remove: bool
    is_active: bool
    created_at: datetime

    @field_validator("id", mode="before")
    @classmethod
    def cast_id_to_str(cls, value):
        return str(value)


class InviteLinksResponse(BaseModel):
    invites: list[InviteLinkResponse]


class JoinInviteResponse(BaseModel):
    list: ListSummaryResponse
    membership: Optional[ListMemberResponse] = None
