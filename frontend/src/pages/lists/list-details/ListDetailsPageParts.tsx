import { ActionMenu } from "@/components/ui/ActionMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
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
import {
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  ListPlus,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { ItemPreview, SteamReviews } from "./ItemPreview";
import { Dialog } from "radix-ui";
import { Link, useNavigate } from "react-router";

export type MemberDraft = { can_add: boolean };

function ListDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content
          asChild
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto"
        >
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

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
    <ListDialog onClose={onClose}>
      <Card className="max-w-xl">
        <CardHeader>
          <Dialog.Title className="text-lg font-semibold">Кто голосовал</Dialog.Title>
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
              {data &&
                [data.likes, data.dislikes].map((list, index) => (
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
            <Button variant="outline" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        </CardContent>
      </Card>
    </ListDialog>
  );
}

export function AddToMyListModal({
  isOpen,
  title,
  lists,
  loading,
  error,
  selectedListId,
  isSubmitting,
  onSelect,
  onSubmit,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  lists: ListSummary[];
  loading: boolean;
  error: string | null;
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
    <ListDialog onClose={onClose}>
      <Card className="max-w-xl">
        <CardHeader>
          <Dialog.Title className="text-lg font-semibold">Добавить в мой список</Dialog.Title>
          <CardDescription>{title}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {loading ? (
            <Skeleton className="h-14 w-full" />
          ) : lists.length === 0 ? (
            <p className="text-muted-foreground text-sm">Нет доступных списков.</p>
          ) : (
            <div className="grid gap-2">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => onSelect(list.id)}
                  aria-pressed={selectedListId === list.id}
                  className="rounded-lg px-3 py-2 text-left text-sm wrap-anywhere hover:bg-muted aria-pressed:bg-secondary aria-pressed:ring-1 aria-pressed:ring-primary"
                >
                  {list.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button
              onClick={onSubmit}
              disabled={loading || lists.length === 0 || !selectedListId || isSubmitting}
            >
              {isSubmitting ? "Добавляем..." : "Добавить"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </ListDialog>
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
    <ListDialog onClose={onClose}>
      <Card className="max-w-lg">
        <CardHeader>
          <Dialog.Title className="text-lg font-semibold">Приглашение в список</Dialog.Title>
          <CardDescription>Войдите, чтобы присоединиться к списку.</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Позже
          </Button>
          <Button onClick={onAuth}>Авторизоваться</Button>
        </CardContent>
      </Card>
    </ListDialog>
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
    <ListDialog onClose={onClose}>
      <Card className="max-w-2xl">
        <CardHeader>
          <Dialog.Title className="text-lg font-semibold">Кому отправить уведомление</Dialog.Title>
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
                    className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2"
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
            <Button variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button disabled={selectedUsers.length === 0 || isSubmitting} onClick={() => void onSubmit()}>
              {isSubmitting ? "Отправляем..." : "Отправить"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </ListDialog>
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
  const meta = item.metadata;
  const name = meta?.name || item.url;
  const isSteam = meta?.source_type === "steam";
  const percent = meta?.steam_reviews_percent;
  const tags = meta?.tags.filter((tag) => tag !== "Unknown") ?? [];
  const backgroundImage = meta?.background_img;
  const images = meta?.images ?? [];
  const actions = [
    ...(canNotify
      ? [
          { label: "Уведомить всех", icon: Bell, onSelect: () => void onNotifyAll?.(item) },
          { label: "Выбрать получателей", icon: Users, onSelect: () => onOpenNotifySelect?.(item) },
        ]
      : []),
    ...(canDelete
      ? [
          {
            label: "Удалить из списка",
            icon: Trash2,
            destructive: true,
            onSelect: () => {
              if (window.confirm(`Удалить «${name}» из списка?`)) void onDelete(item);
            },
          },
        ]
      : []),
  ];

  return (
    <article className="@container relative isolate min-w-0 overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-border">
      {backgroundImage ? (
        <div
          className={[
            "pointer-events-none absolute inset-0 z-0 transition-opacity duration-500",
            isPreviewHover ? "opacity-10" : "opacity-5",
          ].join(" ")}
        >
          <img src={backgroundImage} alt="" className="h-full w-full object-cover" />
        </div>
      ) : null}

      <div
        className={[
          "relative z-10 grid grid-cols-[min(32%,9rem)_minmax(0,1fr)] gap-y-4 pb-4 @xl:h-[400px] @xl:grid-rows-[auto_minmax(0,1fr)_auto] @xl:pb-0 transition-[grid-template-columns] duration-400",
          isPreviewHover && images.length > 1 ? "md:grid-cols-[710px_1fr]" : "md:grid-cols-[280px_1fr]",
        ].join(" ")}
      >
        <Link
          to={item.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Открыть «${name}»`}
          className="block h-full min-h-40 overflow-hidden rounded-br-lg @xl:row-span-full @xl:rounded-none"
        >
          <ItemPreview
            name={name}
            images={images}
            isHover={isPreviewHover}
            onHoverChange={setIsPreviewHover}
          />
        </Link>

        <div className="flex min-w-0 items-start justify-between gap-1 px-4 pt-4 @xl:px-5 @xl:pt-5">
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-base leading-snug font-semibold @xl:line-clamp-2 @xl:text-xl">
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline"
              >
                {name} <ArrowUpRight className="text-muted-foreground inline size-4" />
              </a>
            </h2>
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
              {isSteam ? <span>Steam</span> : meta?.source_type === "modpack" && <span>CurseForge</span>}
              {addedByLabel && (
                <Link to={getPublicProfilePath(item.added_by_user_id)} className="truncate hover:underline">
                  {addedByLabel}
                </Link>
              )}
              <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("ru-RU")}</time>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] font-medium">
              {isSteam && <SteamReviews percent={percent ?? null} />}
              {meta?.modpack_minecraft_version && <span>Minecraft {meta.modpack_minecraft_version}</span>}
              {meta?.modpack_downloads != null && (
                <span>Загрузок: {meta.modpack_downloads.toLocaleString("ru")}</span>
              )}
            </div>
          </div>
          {actions.length > 0 && (
            <ActionMenu
              label={`Действия с записью «${name}»`}
              disabled={isNotifying}
              actions={actions}
              className="-mt-1.5 -mr-1.5"
            />
          )}
        </div>

        <div className="col-span-full min-h-0 min-w-0 space-y-3 overflow-hidden px-4 @xl:col-span-1 @xl:px-5">
          {meta?.description && (
            <p className="line-clamp-5 text-sm leading-6 wrap-anywhere">{meta.description}</p>
          )}
          {tags.length > 0 && (
            <p className="text-muted-foreground line-clamp-2 text-[0.8125rem] wrap-anywhere">
              {tags.join(", ")}
            </p>
          )}
        </div>
        {showActions && (
          <div className="@container/actions col-span-full flex min-w-0 flex-wrap items-center gap-1 self-end px-3 @xl:col-span-1 @xl:px-4 @xl:pb-5">
            <Button
              variant={item.current_vote === "like" ? "secondary" : "ghost"}
              aria-pressed={item.current_vote === "like"}
              aria-label={`Нравится: ${item.likes}`}
              className="px-2 tabular-nums aria-pressed:text-success"
              onClick={() => void onVote(item, "like")}
            >
              <ThumbsUp />
              {item.likes}
            </Button>
            <Button
              variant={item.current_vote === "dislike" ? "destructive" : "ghost"}
              aria-pressed={item.current_vote === "dislike"}
              aria-label={`Не нравится: ${item.dislikes}`}
              className="px-2 tabular-nums"
              onClick={() => void onVote(item, "dislike")}
            >
              <ThumbsDown />
              {item.dislikes}
            </Button>
            <Button variant="ghost" onClick={() => void onOpenVotes(item)} aria-label="Голоса" title="Голоса">
              <Users />
              <span className="hidden @min-[25rem]/actions:inline">Голоса</span>
            </Button>
            {isAuthenticated && (
              <Button
                variant="outline"
                className="ml-auto"
                onClick={() => onAddToMyList(item)}
                aria-label="Добавить в другой список"
                title="Добавить в другой список"
              >
                <ListPlus />
                <span className="hidden @min-[25rem]/actions:inline">В другой список</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function AddPermission({
  checked,
  onChange,
  label = "Может добавлять",
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
}) {
  return (
    <label className="inline-flex min-h-8 w-fit cursor-pointer items-center gap-2 text-sm">
      <span className="relative flex size-4 shrink-0">
        <input
          type="checkbox"
          className="peer size-full cursor-pointer appearance-none rounded-[5px] border border-muted-foreground bg-background checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring forced-colors:appearance-auto"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <Check
          aria-hidden
          className="pointer-events-none absolute inset-px hidden size-3.5 text-primary-foreground peer-checked:block forced-colors:invisible"
          strokeWidth={3}
        />
      </span>
      {label}
    </label>
  );
}

function inviteRights(invite: InviteLink) {
  if (invite.can_add && invite.can_remove) return "Можно добавлять и удалять записи";
  if (invite.can_add) return "Можно добавлять записи";
  if (invite.can_remove) return "Можно удалять записи";
  return "Только просмотр";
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
    <ListDialog onClose={onClose}>
      <Card className="max-w-2xl">
        <CardHeader>
          <Dialog.Title className="text-xl font-semibold">Управление доступом</Dialog.Title>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-5">
          {isLoading ? (
            <div className="grid gap-5" aria-busy>
              <Skeleton className="h-28" />
              <Skeleton className="h-20" />
              <Skeleton className="h-40" />
            </div>
          ) : (
            <>
              <section aria-label="Добавить пользователя" className="grid min-w-0 gap-2">
                <label htmlFor="access-username" className="font-semibold">
                  Добавить пользователя
                </label>
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void onSearchUsers();
                  }}
                >
                  <Input
                    id="access-username"
                    value={searchUsersQuery}
                    onChange={(event) => onSearchUsersQueryChange(event.target.value)}
                    placeholder="Имя пользователя"
                  />
                  <Button type="submit" variant="outline" disabled={isSearchingUsers}>
                    {isSearchingUsers ? "Ищем…" : "Найти"}
                  </Button>
                </form>
                <AddPermission checked={shareCanAdd} onChange={onShareCanAddChange} />
                {searchResults.map((user) => (
                  <div key={user.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium wrap-anywhere">@{user.username}</span>
                    <Button
                      size="sm"
                      disabled={isSharingUserId === user.id}
                      onClick={() => void onShareWithUser(user)}
                    >
                      {isSharingUserId === user.id ? "Добавляем…" : "Выдать доступ"}
                    </Button>
                  </div>
                ))}
              </section>

              <section aria-label="Пользователи с доступом" className="min-w-0 space-y-3 border-t pt-5">
                <h3 className="font-semibold">Пользователи с доступом</h3>
                {sharedMembers.length === 0 && (
                  <p className="text-muted-foreground">Пока никто не добавлен.</p>
                )}
                {sharedMembers.map((member) => {
                  const profile = profilesById[member.user_id];
                  const canAdd = memberDrafts[member.user_id]?.can_add ?? member.can_add;
                  return (
                    <div key={member.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="mr-auto min-w-0 font-medium wrap-anywhere">
                        {profile ? (
                          <Link to={getPublicProfilePath(profile.id)} className="hover:underline">
                            @{profile.username}
                          </Link>
                        ) : (
                          member.user_id
                        )}
                      </div>
                      <AddPermission
                        label="Добавлять"
                        checked={canAdd}
                        onChange={(value) => onMemberCanAddChange(member.user_id, value)}
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={canAdd === member.can_add || isSavingMemberUserId === member.user_id}
                          onClick={() => void onSaveMemberRights(member)}
                        >
                          {isSavingMemberUserId === member.user_id ? "Сохраняем…" : "Сохранить"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          disabled={isRemovingMemberUserId === member.user_id}
                          onClick={() => void onRemoveSharedUser(member.user_id)}
                        >
                          {isRemovingMemberUserId === member.user_id ? "Удаляем…" : "Удалить"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </section>

              <section aria-label="Ссылки-приглашения" className="min-w-0 space-y-3 border-t pt-5">
                <div className="space-y-1">
                  <h3 className="font-semibold">Ссылки-приглашения</h3>
                  <CardDescription>Ссылки действуют, пока вы их не отзовёте.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <AddPermission checked={inviteCanAdd} onChange={onInviteCanAddChange} />
                  <Button disabled={isCreatingInvite} onClick={() => void onCreateInvite()}>
                    {isCreatingInvite ? "Создаём…" : "Создать ссылку"}
                  </Button>
                </div>
                {inviteLinks.map((invite, index) => {
                  const copied = copiedInviteId === invite.id;
                  return (
                    <div key={invite.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor={`invite-${invite.id}`} className="text-muted-foreground">
                          {inviteRights(invite)}
                        </label>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          disabled={isDeletingInviteId === invite.id}
                          onClick={() => void onDeleteInvite(invite.id)}
                        >
                          {isDeletingInviteId === invite.id ? "Отзываем…" : "Отозвать"}
                        </Button>
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <Input
                          id={`invite-${invite.id}`}
                          readOnly
                          value={createInviteUrl(invite.token)}
                          className="truncate"
                          onFocus={(event) => event.currentTarget.select()}
                        />
                        <Button
                          variant="outline"
                          aria-label={copied ? "Скопировано" : `Копировать ссылку ${index + 1}`}
                          onClick={() => void onCopyInvite(invite)}
                        >
                          {copied ? <Check className="text-success" /> : <Copy />}
                          <span className="hidden sm:inline">{copied ? "Скопировано" : "Копировать"}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </section>
            </>
          )}
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        </CardContent>
      </Card>
    </ListDialog>
  );
}
