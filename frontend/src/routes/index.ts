export const RoutePath = {
  Root: "/",
  Lists: "/lists",
  Search: "/search",
  ListDetails: "/lists/:listId",
  Notifications: "/notifications",
  Friends: "/friends",
  PublicProfile: "/profiles/:userId",
  Auth: "/auth",
  NotFound: "*",
} as const;

export const getPublicProfilePath = (userId: string): string => `/profiles/${userId}`;
export const getListPath = (listId: string): string => `/lists/${listId}`;

export const PENDING_INVITE_REDIRECT_KEY = "pendingInviteRedirectPath";
