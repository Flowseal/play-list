import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ListCard } from "@/components/lists/ListCard";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { roleDisplayMap, type ListSummary, type UserProfile } from "@/types/api";

export function ProfileHeaderCard({
  profile,
  isOwnProfile,
  isFollowing,
  onToggleFollow,
}: {
  profile: UserProfile;
  isOwnProfile: boolean;
  isFollowing: boolean;
  onToggleFollow: () => void;
}) {
  const initials = profile.username.slice(0, 2).toUpperCase();

  return (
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
              onClick={onToggleFollow}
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
  );
}

export function ProfileListsSection({ lists }: { lists: ListSummary[] }) {
  return (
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
  );
}
