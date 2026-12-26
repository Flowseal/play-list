import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ListCard } from "@/components/lists/ListCard";
import { Button } from "@/components/ui/button";
import { ListGrid } from "@/pages/lists/lists-page/ListsPageParts";
import { roleDisplayMap, type ListSummary, type UserProfile } from "@/types/api";

export function ProfileHeaderCard({
  profile,
  showFollow,
  isFollowing,
  onToggleFollow,
}: {
  profile: UserProfile;
  showFollow: boolean;
  isFollowing: boolean;
  onToggleFollow: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center gap-4">
      <Avatar className="size-14">
        <AvatarImage src={profile.avatar_url ?? undefined} alt="" />
        <AvatarFallback>{profile.username.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 basis-44">
        <h1 className="text-2xl font-semibold md:text-3xl">{profile.username}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {roleDisplayMap[profile.role]} с {new Date(profile.created_at).toLocaleDateString("ru-RU")}
        </p>
      </div>
      {showFollow && (
        <Button variant={isFollowing ? "outline" : "default"} onClick={onToggleFollow}>
          {isFollowing ? "Не отслеживать" : "Отслеживать"}
        </Button>
      )}
    </header>
  );
}

export function ProfileListsSection({ lists }: { lists: ListSummary[] }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Списки</h2>
      {lists.length === 0 ? (
        <p className="text-muted-foreground text-sm">Доступных списков пока нет.</p>
      ) : (
        <ListGrid
          entries={lists}
          label="Списки пользователя"
          renderCard={(list) => <ListCard key={list.id} list={list} />}
        />
      )}
    </section>
  );
}
