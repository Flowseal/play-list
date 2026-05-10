import { AuthRequiredCard } from "@/components/auth/AuthRequiredCard";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api } from "@/lib/api";
import { ListItemCard, VotersModal } from "@/pages/lists/list-details/ListDetailsPageParts";
import { getListPath, getPublicProfilePath, RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type {
  ItemVotesResponse,
  ListItem,
  ListItemVoteType,
  ListSummary,
  Notification,
  NotificationCollectionResponse,
  UserProfile,
} from "@/types/api";
import { ThumbsDown, ThumbsUp, Users } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

const renderActors = (actors: Notification["actors"]): ReactNode => {
  if (actors.length === 0) {
    return "Кто-то";
  }

  return actors.map((actor, index) => (
    <Fragment key={actor.id}>
      {index > 0 ? (index === actors.length - 1 ? " и " : ", ") : null}
      <Link
        to={getPublicProfilePath(actor.id)}
        className="underline underline-offset-4 hover:no-underline"
      >
        @{actor.username}
      </Link>
    </Fragment>
  ));
};

const getNotificationText = (
  notification: Notification,
  listNamesById: Record<string, string>,
): ReactNode => {
  if (notification.notification_type === "item_like") {
    return (
      <>
        {renderActors(notification.actors)} {notification.actors.length <= 1 ? "поставил" : "поставили"} лайк
      </>
    );
  }

  const listName = listNamesById[notification.list_id] ?? notification.list_id;

  return (
    <>
      {renderActors(notification.actors)} {notification.actors.length <= 1 ? "отправил" : "отправили"} уведомление (из списка {" "}
      <Link
        to={getListPath(notification.list_id)}
        className="underline underline-offset-4 hover:no-underline"
      >
        {listName}
      </Link>)
    </>
  );
};

const noop = () => undefined;
const noopAsync = async () => undefined;

export function NotificationsPage() {
  const navigate = useNavigate();
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const currentUserId = useStoreValue(() => rootStore.sessionStore.user?.id);
  const currentUsername = useStoreValue(() => rootStore.sessionStore.user?.username);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingReadIds, setPendingReadIds] = useState<Set<string>>(new Set());
  const [pendingVoteIds, setPendingVoteIds] = useState<Set<string>>(new Set());
  const [addedByUsernames, setAddedByUsernames] = useState<Record<string, string>>({});
  const [listNamesById, setListNamesById] = useState<Record<string, string>>({});

  const [votesModalItemId, setVotesModalItemId] = useState<string | null>(null);
  const [votes, setVotes] = useState<ItemVotesResponse | null>(null);
  const [isVotesLoading, setIsVotesLoading] = useState(false);

  useEffect(() => {
    if (!currentUserId || !currentUsername) {
      return;
    }

    setAddedByUsernames((current) => ({
      ...current,
      [currentUserId]: currentUsername,
    }));
  }, [currentUserId, currentUsername]);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const loadNotifications = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await api.get<NotificationCollectionResponse>("/notifications");
        if (cancelled) {
          return;
        }

        setNotifications(response.notifications);

        const authorIds = Array.from(
          new Set(response.notifications.map((notification) => notification.item.added_by_user_id)),
        );
        const listIds = Array.from(
          new Set(response.notifications.map((notification) => notification.list_id)),
        );
        if (authorIds.length > 0) {
          const profiles = await Promise.allSettled(
            authorIds.map((userId) => api.get<UserProfile>(`/profiles/${userId}`)),
          );

          if (cancelled) {
            return;
          }

          const loaded: Record<string, string> = {};
          profiles.forEach((result) => {
            if (result.status === "fulfilled") {
              loaded[result.value.id] = result.value.username;
            }
          });

          if (Object.keys(loaded).length > 0) {
            setAddedByUsernames((current) => ({ ...current, ...loaded }));
          }
        }

        if (listIds.length > 0) {
          const lists = await Promise.allSettled(
            listIds.map((listId) => api.get<ListSummary>(`/lists/${listId}`)),
          );

          if (cancelled) {
            return;
          }

          const loaded: Record<string, string> = {};
          lists.forEach((result) => {
            if (result.status === "fulfilled") {
              loaded[result.value.id] = result.value.name;
            }
          });

          if (Object.keys(loaded).length > 0) {
            setListNamesById((current) => ({ ...current, ...loaded }));
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить уведомления");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadNotifications();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const handleOpenVotes = async (item: ListItem, notificationId?: string) => {
    setVotesModalItemId(item.id);
    setVotes(null);
    setIsVotesLoading(true);

    try {
      const path = notificationId
        ? `/lists/items/${item.id}/votes?notification_id=${encodeURIComponent(notificationId)}`
        : `/lists/items/${item.id}/votes`;
      const loadedVotes = await api.get<ItemVotesResponse>(path);
      setVotes(loadedVotes);
    } catch (votesError) {
      setError(votesError instanceof Error ? votesError.message : "Не удалось загрузить голоса");
    } finally {
      setIsVotesLoading(false);
    }
  };

  const handleMarkAsRead = async (notificationId: string) => {
    setPendingReadIds((current) => {
      const next = new Set(current);
      next.add(notificationId);
      return next;
    });

    try {
      await api.post(`/notifications/${notificationId}/read`);
      setNotifications((current) =>
        current.filter((notification) => notification.id !== notificationId),
      );
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Не удалось обновить уведомление");
    } finally {
      setPendingReadIds((current) => {
        const next = new Set(current);
        next.delete(notificationId);
        return next;
      });
    }
  };

  const handleVoteFromNotification = async (
    notification: Notification,
    item: ListItem,
    voteType: ListItemVoteType,
  ) => {
    if (!isAuthenticated) {
      navigate(RoutePath.Auth);
      return;
    }

    setPendingVoteIds((current) => {
      const next = new Set(current);
      next.add(notification.id);
      return next;
    });

    try {
      const votePath = notification.id
        ? `/lists/items/${item.id}/vote?notification_id=${encodeURIComponent(notification.id)}`
        : `/lists/items/${item.id}/vote`;

      if (item.current_vote === voteType) {
        await api.delete<ListItem>(votePath);
      } else {
        await api.post<ListItem>(votePath, { vote_type: voteType });
      }

      await api.post(`/notifications/${notification.id}/read`);
      setNotifications((current) =>
        current.filter((currentNotification) => currentNotification.id !== notification.id),
      );
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : "Не удалось обновить голос");
    } finally {
      setPendingVoteIds((current) => {
        const next = new Set(current);
        next.delete(notification.id);
        return next;
      });
    }
  };

  if (isSessionRefreshing) {
    return <Skeleton className="h-36 w-full" />;
  }

  if (!isAuthenticated) {
    return (
      <AuthRequiredCard
        title="Раздел уведомлений доступен после авторизации"
        description="Авторизуйтесь, чтобы просматривать уведомления."
      />
    );
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-3xl">Уведомления</h1>
        <p className="text-muted-foreground">Новые лайки и уведомления по карточкам.</p>
      </div>

      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : notifications.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Пусто</CardTitle>
            <CardDescription>Непрочитанных уведомлений сейчас нет.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        notifications.map((notification) => (
          <Card key={notification.id} className="overflow-hidden p-0">
            <CardContent className="space-y-4 p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{getNotificationText(notification, listNamesById)}</p>
                  <p className="text-muted-foreground text-xs">
                    {new Date(notification.updated_at).toLocaleString()}
                  </p>
                </div>
                {notification.notification_type === "item_bell" ? (
                  <div className="bg-muted/60 flex items-center gap-1 rounded-lg p-2 border shadow shadow-[0_0_10px_1px_rgba(59,130,246,0.3)]">
                    <Button
                      size="sm"
                      variant={notification.item.current_vote === "like" ? "default" : "outline"}
                      className={notification.item.current_vote === "like" ? "bg-green-600/80" : ""}
                      disabled={pendingVoteIds.has(notification.id)}
                      onClick={() =>
                        void handleVoteFromNotification(notification, notification.item, "like")
                      }
                    >
                      <ThumbsUp /> ({notification.item.likes})
                    </Button>
                    <Button
                      size="sm"
                      variant={notification.item.current_vote === "dislike" ? "destructive" : "outline"}
                      disabled={pendingVoteIds.has(notification.id)}
                      onClick={() =>
                        void handleVoteFromNotification(notification, notification.item, "dislike")
                      }
                    >
                      <ThumbsDown /> ({notification.item.dislikes})
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pendingVoteIds.has(notification.id)}
                      onClick={() => void handleOpenVotes(notification.item, notification.id)}
                    >
                      ?
                    </Button>
                  </div>
                ) : (
                  <div className="bg-muted/60 flex items-center gap-1 rounded-lg p-2 border shadow shadow-[0_0_10px_1px_rgba(59,130,246,0.3)]">
                    <Button
                      size="sm"   
                      disabled={pendingVoteIds.has(notification.id)}
                      onClick={() => void handleOpenVotes(notification.item, notification.id)}
                    >
                      Голоса
                      <Users />
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={pendingReadIds.has(notification.id) || pendingVoteIds.has(notification.id)}
                        onClick={() => void handleMarkAsRead(notification.id)}
                    >
                      Просмотрено
                    </Button>
                  </div>
                )}
              </div>

              <ListItemCard
                item={notification.item}
                addedByLabel={addedByUsernames[notification.item.added_by_user_id]
                  ? `@${addedByUsernames[notification.item.added_by_user_id]}`
                  : notification.item.added_by_user_id}
                isAuthenticated={isAuthenticated}
                canDelete={false}
                canNotify={false}
                showActions={false}
                onVote={(itemValue, voteType) =>
                  handleVoteFromNotification(notification, itemValue, voteType)
                }
                onOpenVotes={handleOpenVotes}
                onAddToMyList={noop}
                onDelete={noopAsync}
              />
            </CardContent>
          </Card>
        ))
      )}

      <VotersModal
        isOpen={votesModalItemId !== null}
        data={votes}
        isLoading={isVotesLoading}
        onClose={() => setVotesModalItemId(null)}
      />
    </section>
  );
}
