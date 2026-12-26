export type ThemeMode = "system" | "light" | "dark";

export const roleDisplayMap: Record<string, string> = {
  user: "Пользователь",
  admin: "Администратор",
  moder: "Модератор",
};

export type UserProfile = {
  id: string;
  username: string;
  avatar_url: string | null;
  created_at: string;
  role: "admin" | "moder" | "user";
};

export type AuthUser = {
  id: string;
  username: string;
  email: string | null;
  avatar_url: string | null;
  role: "admin" | "moder" | "user";
  suspended: boolean;
  created_at: string;
};

export type AuthProvider = {
  name: string;
  image_url: string;
};

export type ProvidersListResponse = {
  providers: AuthProvider[];
};

export type FollowingListResponse = {
  users: UserProfile[];
};

export type SourceType = "steam" | "modpack" | "other";

export type ListSummary = {
  id: string;
  name: string;
  owner_id: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  items_count: number;
  new_items_count: number;
  last_seen_item_id: string | null;
  source_counts: Record<SourceType, number>;
  can_add: boolean;
  can_remove: boolean;
};

export type ListCollectionResponse = {
  lists: ListSummary[];
};

export type TrackedList = {
  owner: UserProfile;
  list: ListSummary;
};

export type ListItemVoteType = "like" | "dislike";

export type ListItemMetadata = {
  source_type: SourceType;
  name: string;
  description: string;
  tags: string[];
  images: string[];
  background_img: string | null;
  steam_reviews_percent: number | null;
  modpack_downloads: number | null;
  modpack_minecraft_version: string | null;
  last_parsed_at: string;
};

export type ListItem = {
  id: string;
  list_id: string;
  url: string;
  added_by_user_id: string;
  created_at: string;
  updated_at?: string | null;
  likes: number;
  dislikes: number;
  current_vote: ListItemVoteType | null;
  metadata: ListItemMetadata | null;
};

export type ListItemsResponse = {
  items: ListItem[];
  total: number;
  page: number;
  page_size: number;
};

export type ListMember = {
  id: string;
  list_id: string;
  user_id: string;
  can_add: boolean;
  can_remove: boolean;
  created_at: string;
};

export type ListMembersResponse = {
  members: ListMember[];
};

export type InviteLink = {
  id: string;
  list_id: string;
  token: string;
  can_add: boolean;
  can_remove: boolean;
  is_active: boolean;
  created_at: string;
};

export type InviteLinksResponse = {
  invites: InviteLink[];
};

export type JoinInviteResponse = {
  list: ListSummary;
  membership: ListMember | null;
};

export type VoteUser = {
  id: string;
  username: string;
  avatar_url: string | null;
};

export type ItemVotesResponse = {
  likes: VoteUser[];
  dislikes: VoteUser[];
};

export type ItemNotifyMode = "all" | "selected";

export type ItemNotifyRequest = {
  mode: ItemNotifyMode;
  recipient_user_ids?: string[];
};

export type ItemNotifyResponse = {
  sent_count: number;
};

export type ItemNotifyCandidatesResponse = {
  suggested_users: VoteUser[];
  users: VoteUser[];
};

export type NotificationType = "item_like" | "item_bell";

export type Notification = {
  id: string;
  list_id: string;
  item_id: string;
  notification_type: NotificationType;
  actors: VoteUser[];
  item: ListItem;
  is_read: boolean;
  created_at: string;
  updated_at: string;
};

export type NotificationCollectionResponse = {
  notifications: Notification[];
};
