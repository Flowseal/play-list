import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { getPublicProfilePath } from "@/routes";
import type { UserProfile } from "@/types/api";
import { useNavigate } from "react-router";

export function UserRow({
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
