import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AuthRequiredCard } from "@/components/auth/AuthRequiredCard";
import { ListCard } from "@/components/lists/ListCard";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api } from "@/lib/api";
import { rootStore } from "@/stores/root-store";
import { roleDisplayMap, type ListCollectionResponse, type ListSummary, type UserProfile } from "@/types/api";
import { useEffect, useState } from "react";
import { useParams } from "react-router";

export function PublicProfilePage() {
  const { userId } = useParams();
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const currentUserId = useStoreValue(() => rootStore.sessionStore.user?.id);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const profileId = profile?.id ?? "";
  const isFollowing = useStoreValue(() =>
    profileId ? rootStore.friendsStore.isFollowing(profileId) : false,
  );

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    void rootStore.friendsStore.ensureFollowingLoaded();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!userId) {
      setError("Пользователь не найден");
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const loadProfile = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const [profileResponse, listsResponse] = await Promise.all([
          api.get<UserProfile>(`/profiles/${userId}`),
          api.get<ListCollectionResponse>(`/profiles/${userId}/lists`),
        ]);

        if (cancelled) {
          return;
        }

        setProfile(profileResponse);
        setLists(listsResponse.lists);
      } catch (loadError) {
        if (cancelled) {
          return;
        }

        setProfile(null);
        setLists([]);
        setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить профиль");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userId]);

  if (isSessionRefreshing) {
    return <Skeleton className="h-36 w-full" />;
  }

  if (isLoading) {
    return (
      <section className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </section>
    );
  }

  if (error || !profile) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold md:text-3xl">Профиль пользователя</h1>
        <p className="text-destructive text-sm">{error ?? "Профиль не найден"}</p>
      </section>
    );
  }

  const initials = profile.username.slice(0, 2).toUpperCase();
  const isOwnProfile = profile.id === currentUserId;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold md:text-3xl">Профиль пользователя</h1>

      <Card className="w-full">
        <CardHeader>
          <div className="flex items-center gap-4">
            <Avatar className="size-14">
              <AvatarImage src={profile.avatar_url ?? undefined} alt={profile.username} />
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div>
              <CardTitle>{profile.username}</CardTitle>
              {roleDisplayMap[profile.role]}
            </div>
            {!isOwnProfile ? (
              <Button
                className="ml-auto"
                variant={isFollowing ? "outline" : "default"}
                onClick={() =>
                  isFollowing
                    ? void rootStore.friendsStore.unfollowUser(profile.id)
                    : void rootStore.friendsStore.followUser(profile.id)
                }
              >
                {isFollowing ? "Не отслеживать" : "Отслеживать"}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p>
            <span className="text-muted-foreground">Создан:</span>{" "}
            {new Date(profile.created_at).toLocaleDateString()}
          </p>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">Списки пользователя</h2>
          <p className="text-muted-foreground text-sm">
            Доступные вам списки этого пользователя.
          </p>
        </div>

        {lists.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground">Доступных списков пока нет.</CardContent>
          </Card>
        ) : (
          <div className="flex flex-wrap gap-3">
            {lists.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
