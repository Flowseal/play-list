import { ProfileHeaderCard, ProfileListsSection } from "@/pages/profile/public-profile/PublicProfileParts";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api } from "@/lib/api";
import { rootStore } from "@/stores/root-store";
import { type ListCollectionResponse, type ListSummary, type UserProfile } from "@/types/api";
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

  const isOwnProfile = profile.id === currentUserId;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold md:text-3xl">Профиль пользователя</h1>

      <ProfileHeaderCard
        profile={profile}
        isOwnProfile={isOwnProfile}
        isFollowing={isFollowing}
        onToggleFollow={() => {
          if (isFollowing) {
            void rootStore.friendsStore.unfollowUser(profile.id);
            return;
          }
          void rootStore.friendsStore.followUser(profile.id);
        }}
      />

      <ProfileListsSection lists={lists} />
    </section>
  );
}
