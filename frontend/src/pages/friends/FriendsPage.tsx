import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AuthRequiredCard } from "@/components/auth/AuthRequiredCard";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { getPublicProfilePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type { UserProfile } from "@/types/api";
import { Search } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router";

function UserRow({
  user,
  action,
  actionLabel,
}: {
  user: UserProfile;
  action: () => void;
  actionLabel: string;
}) {
  const navigate = useNavigate();
  const initials = user.username.slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3">
      <button
        type="button"
        onClick={() => navigate(getPublicProfilePath(user.id))}
        className="hover:bg-muted/60 flex min-w-0 items-center gap-3 rounded-xl px-1 py-1 text-left transition-colors"
      >
        <Avatar>
          <AvatarImage src={user.avatar_url ?? undefined} alt={user.username} />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <p className="truncate text-sm font-medium">{user.username}</p>
      </button>
      <Button
        size="sm"
        variant="outline"
        onClick={action}
      >
        {actionLabel}
      </Button>
    </div>
  );
}

export function FriendsPage() {
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const query = useStoreValue(() => rootStore.friendsStore.searchQuery);
  const following = useStoreValue(() => rootStore.friendsStore.followingUsers);
  const searchResults = useStoreValue(() => rootStore.friendsStore.searchResults);
  const isLoading = useStoreValue(() => rootStore.friendsStore.isLoading);
  const isSearching = useStoreValue(() => rootStore.friendsStore.isSearching);
  const backendSearchAvailable = useStoreValue(
    () => rootStore.friendsStore.backendSearchAvailable,
  );
  const error = useStoreValue(() => rootStore.friendsStore.error);
  const visibleSearchResults = searchResults.filter(
    (user) => !rootStore.friendsStore.isFollowing(user.id),
  );

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    void rootStore.friendsStore.loadFollowing();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    const timeoutId = window.setTimeout(() => {
      void rootStore.friendsStore.searchUsers();
    }, 250);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isAuthenticated, query]);

  if (isSessionRefreshing) {
    return <Skeleton className="h-36 w-full" />;
  }

  if (!isAuthenticated) {
    return (
      <AuthRequiredCard
        title="Раздел друзей доступен после авторизации"
        description="Авторизуйтесь, чтобы отслеживать пользователей и искать новые профили."
      />
    );
  }

  return (
    <section className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-3xl">Друзья</h1>
        <p className="text-muted-foreground">
          Люди, которых вы отслеживаете, и поиск других пользователей.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Поиск пользователей</CardTitle>
          <CardDescription>Введите минимум 2 символа.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
            <Input
              value={query}
              onChange={(event) => rootStore.friendsStore.setSearchQuery(event.target.value)}
              placeholder="Найти пользователя"
              className="pl-9"
            />
          </div>

          {!backendSearchAvailable && query.trim().length >= 2 ? (
            <p className="text-muted-foreground text-sm">
              Серверный поиск пока недоступен, показана локальная фильтрация по отслеживаемым.
            </p>
          ) : null}

          {isSearching ? <Skeleton className="h-14 w-full" /> : null}

          {visibleSearchResults.length > 0 ? (
            <div className="grid gap-2">
              {visibleSearchResults.map((user) => {
                return (
                  <UserRow
                    key={user.id}
                    user={user}
                    action={() => void rootStore.friendsStore.followUser(user.id)}
                    actionLabel="Отслеживать"
                  />
                );
              })}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Отслеживаемые пользователи</CardTitle>
          <CardDescription>Люди, за обновлениями которых вы следите.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <>
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </>
          ) : following.length === 0 ? (
            <p className="text-muted-foreground text-sm">Начните отслеживать кого-то.</p>
          ) : (
            following.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                action={() => void rootStore.friendsStore.unfollowUser(user.id)}
                actionLabel="Не отслеживать"
              />
            ))
          )}
        </CardContent>
      </Card>

      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </section>
  );
}
