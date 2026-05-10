import { Badge } from "@/components/ui/badge";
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
import { getPublicProfilePath } from "@/routes";
import type {
  InviteLink,
  ItemVotesResponse,
  ListItem,
  ListItemVoteType,
  ListMember,
  ListSummary,
  UserProfile,
  VoteUser,
} from "@/types/api";
import { Bell, Copy, ThumbsDown, ThumbsUp, Trash2, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";

type ResolvedType = "steam" | "modpack" | "other";
export type MemberDraft = { can_add: boolean };

export const buildMemberDrafts = (members: ListMember[]): Record<string, MemberDraft> =>
  Object.fromEntries(
    members.map((member) => [
      member.user_id,
      {
        can_add: member.can_add,
      },
    ]),
  );

const resolveItemType = (url: string): ResolvedType => {
  if (url.startsWith("https://store.steampowered.com/app/")) {
    return "steam";
  }
  if (url.startsWith("https://www.curseforge.com/minecraft/modpacks/")) {
    return "modpack";
  }
  return "other";
};

const formatDownloads = (downloads: number | null): string => {
  if (downloads === null) {
    return "-";
  }

  return new Intl.NumberFormat("ru-RU").format(downloads);
};

const getSteamReviewBadge = (percent: number | null) => {
  if (percent === null) {
    return (
      <Badge className="border-zinc-500/40 bg-zinc-500/10 text-zinc-300">
        Отзывы: -
      </Badge>
    );
  }

  if (percent <= 39) {
    return (
      <Badge className="border-red-500/40 bg-red-600/85 text-red-50">
        Отзывы: {`${percent}%`}
      </Badge>
    );
  }

  if (percent <= 69) {
    return (
      <Badge className="border-orange-500/40 bg-orange-500/85 text-orange-50">
        Отзывы: {`${percent}%`}
      </Badge>
    );
  }

  if (percent <= 79) {
    return (
      <Badge className="border-lime-400/40 bg-lime-300/80 text-lime-950">
        Отзывы: {`${percent}%`}
      </Badge>
    );
  }

  if (percent <= 94) {
    return (
      <Badge className="border-emerald-500/40 bg-emerald-600/85 text-emerald-50">
        Отзывы: {`${percent}%`}
      </Badge>
    );
  }

  return (
    <Badge className="border-0 bg-gradient-to-r from-emerald-300 via-emerald-400 to-green-500 text-emerald-950 shadow-md shadow-emerald-900/20">
      Отзывы: {`${percent}%`}
    </Badge>
  );
};

export function VotersModal({
  isOpen,
  data,
  isLoading,
  onClose,
}: {
  isOpen: boolean;
  data: ItemVotesResponse | null;
  isLoading: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  if (!isOpen) {
    return null;
  }

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Кто голосовал</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <>
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-16 w-full" />
            </>
          ) : (
            <>
              {data && [data.likes, data.dislikes].map((list, index) => (
                <div key={index}>
                  <p className="mb-1 text-sm font-medium">{index === 0 ? "Лайкнули" : "Дизлайкнули"}</p>
                  {list.length > 0 ? (
                    <div className="flex flex-wrap gap-2 text-sm">
                      {list.map((user) => (
                        <Button
                          key={user.id}
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() => navigate(getPublicProfilePath(user.id))}
                        >
                          @{user.username}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">-</p>
                  )}
                </div>
              ))}
            </>
          )}

          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>Закрыть</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AddToMyListModal({
  isOpen,
  title,
  lists,
  selectedListId,
  isSubmitting,
  onSelect,
  onSubmit,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  lists: ListSummary[];
  selectedListId: string;
  isSubmitting: boolean;
  onSelect: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Добавить в мой список</CardTitle>
          <CardDescription>{title}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {lists.length === 0 ? (
            <p className="text-muted-foreground text-sm">Нет доступных списков.</p>
          ) : (
            <div className="grid gap-2">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => onSelect(list.id)}
                  className={[
                    "rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                    selectedListId === list.id
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-muted",
                  ].join(" ")}
                >
                  {list.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button
              onClick={onSubmit}
              disabled={lists.length === 0 || !selectedListId || isSubmitting}
            >
              {isSubmitting ? "Добавляем..." : "Добавить"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function InviteAuthRequiredModal({
  isOpen,
  onAuth,
  onClose,
}: {
  isOpen: boolean;
  onAuth: () => void;
  onClose: () => void;
}) {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Приглашение в список</CardTitle>
          <CardDescription>
            Вас пригласили в совместный список, авторизуйтесь чтобы вступить.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Позже</Button>
          <Button onClick={onAuth}>Авторизоваться</Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function NotifyRecipientsModal({
  isOpen,
  query,
  isSearching,
  suggestedUsers,
  searchUsers,
  selectedUsers,
  isSubmitting,
  onQueryChange,
  onToggleUser,
  onRemoveSelected,
  onSubmit,
  onClose,
}: {
  isOpen: boolean;
  query: string;
  isSearching: boolean;
  suggestedUsers: VoteUser[];
  searchUsers: VoteUser[];
  selectedUsers: VoteUser[];
  isSubmitting: boolean;
  onQueryChange: (value: string) => void;
  onToggleUser: (user: VoteUser) => void;
  onRemoveSelected: (userId: string) => void;
  onSubmit: () => Promise<void> | void;
  onClose: () => void;
}) {
  if (!isOpen) {
    return null;
  }

  const selectedIds = new Set(selectedUsers.map((user) => user.id));

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle>Кому отправить уведомление</CardTitle>
          <CardDescription>
            Выберите конкретных пользователей для рассылки.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Предложенные</p>
            {suggestedUsers.length === 0 ? (
              <p className="text-muted-foreground text-sm">Нет доступных пользователей.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {suggestedUsers.map((user) => (
                  <Button
                    key={user.id}
                    size="sm"
                    variant={selectedIds.has(user.id) ? "default" : "outline"}
                    onClick={() => onToggleUser(user)}
                  >
                    @{user.username}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Поиск пользователей"
          />

          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Результаты поиска</p>
            {isSearching ? (
              <Skeleton className="h-10 w-full" />
            ) : searchUsers.length === 0 ? (
              <p className="text-muted-foreground text-sm">Совпадений нет.</p>
            ) : (
              <div className="grid gap-2">
                {searchUsers.map((user) => (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                  >
                    <p className="text-sm">@{user.username}</p>
                    <Button
                      size="sm"
                      variant={selectedIds.has(user.id) ? "default" : "outline"}
                      onClick={() => onToggleUser(user)}
                    >
                      {selectedIds.has(user.id) ? "Выбран" : "Выбрать"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Выбраны</p>
            {selectedUsers.length === 0 ? (
              <p className="text-muted-foreground text-sm">Пока никто не выбран.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {selectedUsers.map((user) => (
                  <Badge key={user.id} variant="secondary" className="gap-1">
                    @{user.username}
                    <button
                      type="button"
                      className="cursor-pointer"
                      onClick={() => onRemoveSelected(user.id)}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button
              disabled={selectedUsers.length === 0 || isSubmitting}
              onClick={() => void onSubmit()}
            >
              {isSubmitting ? "Отправляем..." : "Отправить"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SourcePreview({
  type,
  images,
  isHover,
  onHoverChange,
}: {
  type: ResolvedType;
  images: string[];
  isHover: boolean;
  onHoverChange: (nextValue: boolean) => void;
}) {
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    if (!isHover || images.length <= 1) {
      setActiveSlide(0);
      return;
    }

    let nextIndex = 1;
    setActiveSlide(nextIndex);

    const intervalId = window.setInterval(() => {
      nextIndex = nextIndex + 1 >= images.length ? 1 : nextIndex + 1;
      setActiveSlide(nextIndex);
    }, 1400);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [images, isHover]);

  const palettes: Record<ResolvedType, string[]> = {
    steam: [
      "from-slate-900 via-slate-700 to-slate-500",
      "from-zinc-900 via-slate-600 to-slate-400",
      "from-neutral-900 via-zinc-600 to-zinc-400",
    ],
    modpack: [
      "from-emerald-900 via-emerald-700 to-emerald-500",
      "from-lime-900 via-green-700 to-lime-500",
      "from-green-900 via-emerald-600 to-teal-500",
    ],
    other: [
      "from-stone-900 via-stone-700 to-stone-500",
      "from-gray-900 via-gray-700 to-gray-500",
      "from-zinc-900 via-zinc-700 to-zinc-500",
    ],
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      {images.length > 0
        ? images.map((image, index) => (
            <img
              key={`${image}-${index}`}
              src={image}
              className={[
                "absolute inset-0 h-full w-full object-cover transition-opacity duration-500",
                index === activeSlide ? "opacity-100" : "opacity-0",
              ].join(" ")}
            />
          ))
        : palettes[type].map((palette, index) => (
            <div
              key={palette}
              className={[
                "absolute inset-0 bg-gradient-to-br transition-opacity duration-500",
                palette,
                index === activeSlide ? "opacity-100" : "opacity-0",
              ].join(" ")}
            />
          ))}
    </div>
  );
}

export function ListItemCard({
  item,
  addedByLabel,
  isAuthenticated,
  canDelete,
  canNotify = false,
  isNotifying = false,
  showActions = true,
  onVote,
  onOpenVotes,
  onNotifyAll,
  onOpenNotifySelect,
  onAddToMyList,
  onDelete,
}: {
  item: ListItem;
  addedByLabel: string;
  isAuthenticated: boolean;
  canDelete: boolean;
  canNotify?: boolean;
  isNotifying?: boolean;
  showActions?: boolean;
  onVote: (item: ListItem, voteType: ListItemVoteType) => Promise<void>;
  onOpenVotes: (item: ListItem) => Promise<void>;
  onNotifyAll?: (item: ListItem) => Promise<void> | void;
  onOpenNotifySelect?: (item: ListItem) => void;
  onAddToMyList: (item: ListItem) => void;
  onDelete: (item: ListItem) => Promise<void>;
}) {
  const [isPreviewHover, setIsPreviewHover] = useState(false);
  const [isDeleteArmed, setIsDeleteArmed] = useState(false);
  const [isNotifyMenuOpen, setIsNotifyMenuOpen] = useState(false);
  const name = item.metadata?.name ?? "...";
  const resolvedType = item.metadata?.source_type ?? resolveItemType(item.url);
  const tags = item.metadata?.tags.length ? item.metadata.tags : ["Unknown"];
  const description = item.metadata?.description ?? "Метаданные загружаются.";
  const steamReviews = item.metadata?.steam_reviews_percent ?? null;
  const modpackDownloads = item.metadata?.modpack_downloads ?? null;
  const modpackMinecraftVersion = item.metadata?.modpack_minecraft_version ?? null;
  const backgroundImage = item.metadata?.background_img ?? null;
  const images = item.metadata?.images ?? [];

  return (
    <Card className="relative h-[400px] w-full overflow-hidden gap-0 py-0">
      {canNotify || canDelete ? (
        <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
          {canNotify ? (
            <div className="relative">
              <Button
                size="icon"
                variant="outline"
                disabled={isNotifying}
                onClick={() => setIsNotifyMenuOpen((current) => !current)}
              >
                <Bell />
              </Button>

              {isNotifyMenuOpen ? (
                <div className="bg-card absolute top-full right-0 mt-1 grid min-w-44 gap-1 rounded-lg border p-1 shadow-lg">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-start"
                    disabled={isNotifying}
                    onClick={() => {
                      setIsNotifyMenuOpen(false);
                      if (onNotifyAll) {
                        void onNotifyAll(item);
                      }
                    }}
                  >
                    Всем
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-start"
                    disabled={isNotifying}
                    onClick={() => {
                      setIsNotifyMenuOpen(false);
                      onOpenNotifySelect?.(item);
                    }}
                  >
                    Выбрать...
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {canDelete ? (
            <Button
              size="icon"
              variant={isDeleteArmed ? "destructive" : "outline"}
              onClick={() => {
                if (!isDeleteArmed) {
                  setIsDeleteArmed(true);
                  return;
                }
                void onDelete(item);
              }}
            >
              {isDeleteArmed ? <Trash2 /> : <X />}
            </Button>
          ) : null}
        </div>
      ) : null}

      {backgroundImage ? (
        <div
          className={[
            "pointer-events-none absolute inset-0 z-0 transition-opacity duration-500",
            isPreviewHover ? "opacity-10" : "opacity-5",
          ].join(" ")}
        >
          <img src={backgroundImage} className="h-full w-full object-cover" />
        </div>
      ) : null}

      <div
        className={[
          "relative z-10 grid h-full transition-[grid-template-columns] duration-400",
          isPreviewHover && images.length > 1 ? "md:grid-cols-[710px_1fr]" : "md:grid-cols-[280px_1fr]",
        ].join(" ")}
      >
        <Link to={item.url} target="_blank" rel="noreferrer" className="block h-full">
          <SourcePreview
            type={resolvedType}
            images={images}
            isHover={isPreviewHover}
            onHoverChange={setIsPreviewHover}
          />
        </Link>

        <div className="flex h-full min-h-0 flex-col justify-between p-5">
          <div className="min-h-0 space-y-3 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{name}</span>
              <Badge variant="secondary">
                {resolvedType === "steam"
                  ? "Steam"
                  : resolvedType === "modpack"
                    ? "Modpack"
                    : "Источник"}
              </Badge>
              <span className="text-muted-foreground text-xs">
                Добавлен {new Date(item.created_at).toLocaleDateString()}
              </span>
              <Badge variant="outline">Добавил {addedByLabel}</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              {resolvedType === "steam" ? getSteamReviewBadge(steamReviews) : null}

              {resolvedType === "modpack" ? (
                <>
                  {modpackMinecraftVersion ? (
                    <Badge variant="outline">Minecraft: {modpackMinecraftVersion}</Badge>
                  ) : null}
                  <Badge variant="outline">Скачивания: {formatDownloads(modpackDownloads)}</Badge>
                </>
              ) : null}

              {tags.map((tag) => (
                <Badge key={`${item.id}-${tag}`} variant="secondary">{tag}</Badge>
              ))}
            </div>

            <p className="overflow-hidden text-sm leading-6 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:5]">
              {description}
            </p>
          </div>
          
          {!!showActions && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant={item.current_vote === "like" ? null : "outline"}
                onClick={() => void onVote(item, "like")}
                className={item.current_vote === "like" && "bg-green-600/80" || ""}
              >
                <ThumbsUp /> ({item.likes})
              </Button>
              <Button
                variant={item.current_vote === "dislike" ? "destructive" : "outline"}
                onClick={() => void onVote(item, "dislike")}
              >
                <ThumbsDown /> ({item.dislikes})
              </Button>
              <Button variant="outline" onClick={() => void onOpenVotes(item)}>
                Голоса
                <Users />
              </Button>

              {!!isAuthenticated && (
                <Button variant="outline" className="ml-auto" onClick={() => onAddToMyList(item)}>
                  Добавить в другой список
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export function AccessSettingsModal({
  isOpen,
  isLoading,
  searchUsersQuery,
  onSearchUsersQueryChange,
  onSearchUsers,
  isSearchingUsers,
  shareCanAdd,
  onShareCanAddChange,
  searchResults,
  isSharingUserId,
  onShareWithUser,
  sharedMembers,
  profilesById,
  memberDrafts,
  onMemberCanAddChange,
  isSavingMemberUserId,
  onSaveMemberRights,
  isRemovingMemberUserId,
  onRemoveSharedUser,
  inviteCanAdd,
  onInviteCanAddChange,
  isCreatingInvite,
  onCreateInvite,
  inviteLinks,
  createInviteUrl,
  copiedInviteId,
  onCopyInvite,
  isDeletingInviteId,
  onDeleteInvite,
  onClose,
}: {
  isOpen: boolean;
  isLoading: boolean;
  searchUsersQuery: string;
  onSearchUsersQueryChange: (value: string) => void;
  onSearchUsers: () => Promise<void> | void;
  isSearchingUsers: boolean;
  shareCanAdd: boolean;
  onShareCanAddChange: (value: boolean) => void;
  searchResults: UserProfile[];
  isSharingUserId: string | null;
  onShareWithUser: (user: UserProfile) => Promise<void> | void;
  sharedMembers: ListMember[];
  profilesById: Record<string, UserProfile>;
  memberDrafts: Record<string, MemberDraft>;
  onMemberCanAddChange: (userId: string, value: boolean) => void;
  isSavingMemberUserId: string | null;
  onSaveMemberRights: (member: ListMember) => Promise<void> | void;
  isRemovingMemberUserId: string | null;
  onRemoveSharedUser: (userId: string) => Promise<void> | void;
  inviteCanAdd: boolean;
  onInviteCanAddChange: (value: boolean) => void;
  isCreatingInvite: boolean;
  onCreateInvite: () => Promise<void> | void;
  inviteLinks: InviteLink[];
  createInviteUrl: (token: string) => string;
  copiedInviteId: string | null;
  onCopyInvite: (invite: InviteLink) => Promise<void> | void;
  isDeletingInviteId: string | null;
  onDeleteInvite: (inviteId: string) => Promise<void> | void;
  onClose: () => void;
}) {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-4xl">
        <CardHeader>
          <CardTitle>Управление доступами</CardTitle>
          <CardDescription>
            Выдавайте права конкретным пользователям и создавайте многоразовые ссылки-приглашения.
          </CardDescription>
        </CardHeader>

        <CardContent className="grid max-h-[75vh] gap-5 overflow-y-auto">
          {isLoading ? (
            <>
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Добавить пользователя</CardTitle>
                  <CardDescription>
                    Найдите пользователя по имени и назначьте ему права доступа.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-col gap-2 md:flex-row">
                    <Input
                      value={searchUsersQuery}
                      onChange={(event) => onSearchUsersQueryChange(event.target.value)}
                      placeholder="Введите username"
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void onSearchUsers();
                        }
                      }}
                    />
                    <Button
                      variant="outline"
                      disabled={isSearchingUsers}
                      onClick={() => void onSearchUsers()}
                    >
                      {isSearchingUsers ? "Ищем..." : "Найти"}
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-4 rounded-xl border p-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={shareCanAdd}
                        onChange={(event) => onShareCanAddChange(event.target.checked)}
                      />
                      Может добавлять
                    </label>
                  </div>

                  {searchResults.length > 0 ? (
                    <div className="grid gap-2">
                      {searchResults.map((user) => (
                        <div
                          key={user.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                        >
                          <div>
                            <p className="text-sm font-medium">@{user.username}</p>
                            <p className="text-muted-foreground text-xs">{user.id}</p>
                          </div>
                          <Button
                            size="sm"
                            disabled={isSharingUserId === user.id}
                            onClick={() => void onShareWithUser(user)}
                          >
                            {isSharingUserId === user.id ? "Добавляем..." : "Выдать доступ"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">Совпадений пока нет.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Пользователи с доступом</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {sharedMembers.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Пока никто не добавлен.</p>
                  ) : (
                    sharedMembers.map((member) => {
                      const profile = profilesById[member.user_id];
                      const draft = memberDrafts[member.user_id] ?? {
                        can_add: member.can_add,
                      };

                      return (
                        <div
                          key={member.id}
                          className="grid gap-3 rounded-xl border px-3 py-3 md:grid-cols-[1fr_auto_auto] md:items-center"
                        >
                          <div className="space-y-1">
                            {profile ? (
                              <Link
                                to={getPublicProfilePath(profile.id)}
                                className="text-sm font-medium hover:underline"
                              >
                                @{profile.username}
                              </Link>
                            ) : (
                              <p className="text-sm font-medium">{member.user_id}</p>
                            )}
                            <p className="text-muted-foreground text-xs">{member.user_id}</p>
                          </div>

                          <div className="flex flex-wrap gap-3">
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={draft.can_add}
                                onChange={(event) =>
                                  onMemberCanAddChange(member.user_id, event.target.checked)
                                }
                              />
                              Добавлять
                            </label>
                          </div>

                          <div className="flex gap-2 md:justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isSavingMemberUserId === member.user_id}
                              onClick={() => void onSaveMemberRights(member)}
                            >
                              {isSavingMemberUserId === member.user_id ? "Сохраняем..." : "Сохранить"}
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={isRemovingMemberUserId === member.user_id}
                              onClick={() => void onRemoveSharedUser(member.user_id)}
                            >
                              {isRemovingMemberUserId === member.user_id ? "Удаляем..." : "Удалить"}
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Invite-ссылки</CardTitle>
                  <CardDescription>
                    Ссылки многоразовые. Можно отозвать в любой момент.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={inviteCanAdd}
                        onChange={(event) => onInviteCanAddChange(event.target.checked)}
                      />
                      Может добавлять
                    </label>
                    <Button disabled={isCreatingInvite} onClick={() => void onCreateInvite()}>
                      {isCreatingInvite ? "Создаём..." : "Создать ссылку"}
                    </Button>
                  </div>

                  {inviteLinks.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Ссылок пока нет.</p>
                  ) : (
                    <div className="grid gap-2">
                      {inviteLinks.map((invite) => {
                        const inviteUrl = createInviteUrl(invite.token);
                        return (
                          <div key={invite.id} className="rounded-xl border p-3">
                            <div className="flex flex-wrap gap-2">
                              <Badge variant="secondary">
                                {invite.can_add ? "Добавление" : "Без добавления"}
                              </Badge>
                              <Badge variant="secondary">
                                {invite.can_remove ? "Удаление" : "Без удаления"}
                              </Badge>
                            </div>

                            <p className="text-muted-foreground mt-2 break-all text-xs">{inviteUrl}</p>

                            <div className="mt-3 flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void onCopyInvite(invite)}
                              >
                                <Copy />
                                {copiedInviteId === invite.id ? "Скопировано" : "Копировать"}
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={isDeletingInviteId === invite.id}
                                onClick={() => void onDeleteInvite(invite.id)}
                              >
                                {isDeletingInviteId === invite.id ? "Удаляем..." : "Удалить"}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
