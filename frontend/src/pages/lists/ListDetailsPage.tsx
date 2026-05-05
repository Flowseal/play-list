import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListNameModal } from "@/components/lists/ListNameModal";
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
import { api } from "@/lib/api";
import { getListPath, getPublicProfilePath, RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type {
  FollowingListResponse,
  InviteLink,
  InviteLinksResponse,
  ItemVotesResponse,
  JoinInviteResponse,
  ListItem,
  ListMember,
  ListMembersResponse,
  ListItemsResponse,
  ListItemVoteType,
  ListSummary,
  UserProfile,
} from "@/types/api";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Copy, Settings2, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";

type ResolvedType = "steam" | "modpack" | "other";
type MemberDraft = { can_add: boolean };

const buildMemberDrafts = (members: ListMember[]): Record<string, MemberDraft> =>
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
    )
  }

  if (percent <= 39) {
    return (
      <Badge className="border-red-500/40 bg-red-600/85 text-red-50">
        Отзывы: {`${percent}%`}
      </Badge>
    )
  }

  if (percent <= 69) {
    return (
      <Badge className="border-orange-500/40 bg-orange-500/85 text-orange-50">
        Отзывы: {`${percent}%`}
      </Badge>
    )
  }

  if (percent <= 79) {
    return (
      <Badge className="border-lime-400/40 bg-lime-300/80 text-lime-950">
        Отзывы: {`${percent}%`}
      </Badge>
    )
  }

  if (percent <= 94) {
    return (
      <Badge className="border-emerald-500/40 bg-emerald-600/85 text-emerald-50">
        Отзывы: {`${percent}%`}
      </Badge>
    )
  }

  return (
    <Badge className="border-0 bg-gradient-to-r from-emerald-300 via-emerald-400 to-green-500 text-emerald-950 shadow-md shadow-emerald-900/20">
      Отзывы: {`${percent}%`}
    </Badge>
  )
};

function VotersModal({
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
  if (!isOpen) {
    return null;
  }

  const navigate = useNavigate();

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
              {data && [data.likes, data.dislikes].map((list, i) => (
                <div key={i}>
                  <p className="mb-1 text-sm font-medium">{i == 0 ? "Лайкнули" : "Дизлайкнули"}</p>
                  {list.length > 0 ? (
                    <div className="flex flex-wrap gap-2 text-sm">
                      {list.map((user) => (
                        <Button key={user.id} variant="outline" className="cursor-pointer" onClick={() => navigate(getPublicProfilePath(user.id))}>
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

function AddToMyListModal({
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

function ListItemCard({
  item,
  addedByLabel,
  isAuthenticated,
  canDelete,
  onVote,
  onOpenVotes,
  onAddToMyList,
  onDelete,
}: {
  item: ListItem;
  addedByLabel: string;
  isAuthenticated: boolean;
  canDelete: boolean;
  onVote: (item: ListItem, voteType: ListItemVoteType) => Promise<void>;
  onOpenVotes: (item: ListItem) => Promise<void>;
  onAddToMyList: (item: ListItem) => void;
  onDelete: (item: ListItem) => Promise<void>;
}) {
  const [isPreviewHover, setIsPreviewHover] = useState(false);
  const [isDeleteArmed, setIsDeleteArmed] = useState(false);
  const name = item.metadata?.name ?? "...";
  const resolvedType = item.metadata?.source_type ?? resolveItemType(item.url);
  const tags = item.metadata?.tags.length ? item.metadata.tags : ["Unknown"];
  const description = item.metadata?.description ?? "Метаданные загружаются.";
  const steamReviews = item.metadata?.steam_reviews_percent ?? null;
  const modpackDownloads = item.metadata?.modpack_downloads ?? null;
  const images = item.metadata?.images ?? [];

  return (
    <Card className="relative w-full overflow-hidden gap-0 py-0">
      {canDelete ? (
        <Button
          size="icon"
          variant={isDeleteArmed ? "destructive" : "outline"}
          className="absolute top-3 right-3 z-20"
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

      <div
        className={[
          "grid min-h-[400px] transition-[grid-template-columns] duration-400",
          isPreviewHover ? "md:grid-cols-[710px_1fr]" : "md:grid-cols-[280px_1fr]",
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

        <div className="flex h-full flex-col justify-between p-5">
          <div className="space-y-3">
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
              {resolvedType === "steam" ? (
                getSteamReviewBadge(steamReviews)
              ) : null}

              {resolvedType === "modpack" ? (
                <Badge variant="outline">Скачивания: {formatDownloads(modpackDownloads)}</Badge>
              ) : null}

              {tags.map((tag) => (
                <Badge key={`${item.id}-${tag}`} variant="secondary">{tag}</Badge>
              ))}
            </div>

            <p className="text-sm leading-6">{description}</p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant={item.current_vote === "like" ? null : "outline"}
              onClick={() => void onVote(item, "like")}
              className="bg-green-600/80 hover:bg-green-700/80"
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
              ?
            </Button>

            {isAuthenticated ? (
              <Button variant="outline" className="ml-auto" onClick={() => onAddToMyList(item)}>
                Добавить в другой список
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function ListDetailsPage() {
  const { listId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const currentUserId = useStoreValue(() => rootStore.sessionStore.user?.id);
  const currentUsername = useStoreValue(() => rootStore.sessionStore.user?.username);
  const lists = useStoreValue(() => rootStore.listsStore.lists);
  const myLists = useMemo(
    () => lists.filter((list) => list.owner_id === currentUserId),
    [lists, currentUserId],
  );

  const [listInfo, setListInfo] = useState<ListSummary | null>(null);
  const [items, setItems] = useState<ListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmittingItem, setIsSubmittingItem] = useState(false);
  const [newItemUrl, setNewItemUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [addedByUsernames, setAddedByUsernames] = useState<Record<string, string>>({});

  const [votesModalItemId, setVotesModalItemId] = useState<string | null>(null);
  const [votes, setVotes] = useState<ItemVotesResponse | null>(null);
  const [isVotesLoading, setIsVotesLoading] = useState(false);

  const [addTargetItem, setAddTargetItem] = useState<ListItem | null>(null);
  const [selectedListId, setSelectedListId] = useState("");
  const [isAddingToList, setIsAddingToList] = useState(false);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);

  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isAccessLoading, setIsAccessLoading] = useState(false);
  const [sharedMembers, setSharedMembers] = useState<ListMember[]>([]);
  const [memberDrafts, setMemberDrafts] = useState<Record<string, MemberDraft>>({});
  const [isSavingMemberUserId, setIsSavingMemberUserId] = useState<string | null>(null);
  const [isRemovingMemberUserId, setIsRemovingMemberUserId] = useState<string | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, UserProfile>>({});

  const [searchUsersQuery, setSearchUsersQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [shareCanAdd, setShareCanAdd] = useState(true);
  const [isSharingUserId, setIsSharingUserId] = useState<string | null>(null);

  const [inviteLinks, setInviteLinks] = useState<InviteLink[]>([]);
  const [inviteCanAdd, setInviteCanAdd] = useState(true);
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [isDeletingInviteId, setIsDeletingInviteId] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  const isOwnList = listInfo?.owner_id === currentUserId;
  const isListActionPending = useStoreValue(() =>
    listInfo ? rootStore.listsStore.isListActionPending(listInfo.id) : false,
  );
  const inviteToken = searchParams.get("invite")?.trim() ?? "";

  useEffect(() => {
    if (!listId) {
      return;
    }

    let cancelled = false;

    const loadList = async () => {
      setIsLoading(true);
      setError(null);

      try {
        if (inviteToken && isAuthenticated) {
          const joined = await api.post<JoinInviteResponse>(`/lists/invites/${inviteToken}/join`);
          if (joined.list.id !== listId) {
            navigate(getListPath(joined.list.id), { replace: true });
            return;
          }
        }

        const [loadedList, loadedItems] = await Promise.all([
          api.get<ListSummary>(`/lists/${listId}`),
          api.get<ListItemsResponse>(`/lists/${listId}/items`),
        ]);

        if (cancelled) {
          return;
        }

        setListInfo(loadedList);
        setItems(loadedItems.items);

        const uniqueAuthorIds = Array.from(
          new Set(loadedItems.items.map((item) => item.added_by_user_id)),
        );
        const missingAuthorIds = uniqueAuthorIds.filter((userId) => !addedByUsernames[userId]);

        if (missingAuthorIds.length > 0) {
          const profileResponses = await Promise.allSettled(
            missingAuthorIds.map((userId) => api.get<UserProfile>(`/profiles/${userId}`)),
          );

          const loadedUsernames: Record<string, string> = {};
          profileResponses.forEach((response) => {
            if (response.status === "fulfilled") {
              loadedUsernames[response.value.id] = response.value.username;
            }
          });

          if (Object.keys(loadedUsernames).length > 0) {
            setAddedByUsernames((current) => ({ ...current, ...loadedUsernames }));
          }
        }

        if (inviteToken && isAuthenticated) {
          navigate(getListPath(listId), { replace: true });
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить список");
          setListInfo(null);
          setItems([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadList();
    if (isAuthenticated) {
      void rootStore.listsStore.loadLists();
    }

    return () => {
      cancelled = true;
    };
  }, [inviteToken, isAuthenticated, listId, navigate]);

  useEffect(() => {
    if (!currentUserId || !currentUsername) {
      return;
    }

    setAddedByUsernames((current) => ({
      ...current,
      [currentUserId]: currentUsername,
    }));
  }, [currentUserId, currentUsername]);

  if (isSessionRefreshing) {
    return <Skeleton className="h-36 w-full" />;
  }

  const handleAddItem = async () => {
    if (!listId) {
      return;
    }

    const trimmedUrl = newItemUrl.trim();
    if (!trimmedUrl) {
      return;
    }

    setIsSubmittingItem(true);
    setError(null);

    try {
      const created = await api.post<ListItem>(`/lists/${listId}/items`, { url: trimmedUrl });
      setItems((current) => [created, ...current]);
      if (currentUserId && currentUsername) {
        setAddedByUsernames((current) => ({
          ...current,
          [currentUserId]: currentUsername,
        }));
      }
      setNewItemUrl("");
      if (listInfo) {
        setListInfo({ ...listInfo, items_count: listInfo.items_count + 1 });
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Не удалось добавить элемент");
    } finally {
      setIsSubmittingItem(false);
    }
  };

  const handleVote = async (item: ListItem, voteType: ListItemVoteType) => {
    if (!isAuthenticated) {
      navigate(RoutePath.Auth);
      return;
    }

    try {
      const updated =
        item.current_vote === voteType
          ? await api.delete<ListItem>(`/lists/items/${item.id}/vote`)
          : await api.post<ListItem>(`/lists/items/${item.id}/vote`, { vote_type: voteType });
      
      setItems((current) =>
       current.map((currentItem) => (currentItem.id === item.id ? updated : currentItem)),
      );
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : "Не удалось обновить голос");
    }
  };

  const handleDeleteItem = async (item: ListItem) => {
    if (!listId) {
      return;
    }

    try {
      await api.delete(`/lists/${listId}/items/${item.id}`);
      setItems((current) => current.filter((currentItem) => currentItem.id !== item.id));
      setListInfo((current) =>
        current
          ? {
              ...current,
              items_count: Math.max(0, current.items_count - 1),
            }
          : current,
      );
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Не удалось удалить элемент");
    }
  };

  const openVotes = async (item: ListItem) => {
    setVotesModalItemId(item.id);
    setVotes(null);
    setIsVotesLoading(true);

    try {
      const loadedVotes = await api.get<ItemVotesResponse>(`/lists/items/${item.id}/votes`);
      setVotes(loadedVotes);
    } catch (votesError) {
      setError(votesError instanceof Error ? votesError.message : "Не удалось загрузить голоса");
    } finally {
      setIsVotesLoading(false);
    }
  };

  const openAddToMyList = (item: ListItem) => {
    setAddTargetItem(item);
    setSelectedListId(myLists[0]?.id ?? "");
  };

  const handleAddToMyList = async () => {
    if (!addTargetItem || !selectedListId) {
      return;
    }

    setIsAddingToList(true);
    setError(null);

    try {
      await api.post(`/lists/${selectedListId}/items`, { url: addTargetItem.url });
      setAddTargetItem(null);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Не удалось добавить в ваш список");
    } finally {
      setIsAddingToList(false);
    }
  };

  const handleRenameList = async (name: string): Promise<boolean> => {
    if (!listInfo) {
      return false;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return false;
    }

    const renamed = await rootStore.listsStore.renameList(listInfo.id, trimmedName);
    if (renamed) {
      setListInfo((current) => (current ? { ...current, name: trimmedName } : current));
    }
    return renamed;
  };

  const handleDeleteList = async () => {
    if (!listInfo) {
      return;
    }

    if (!window.confirm(`Удалить список \"${listInfo.name}\"?`)) {
      return;
    }

    const deleted = await rootStore.listsStore.deleteList(listInfo.id);
    if (deleted) {
      navigate(RoutePath.Lists);
    }
  };

  const loadAccessSettings = async () => {
    if (!listInfo) {
      return;
    }

    setIsAccessLoading(true);
    setError(null);

    try {
      const [loadedMembers, loadedInvites] = await Promise.all([
        api.get<ListMembersResponse>(`/lists/${listInfo.id}/shares/users`),
        api.get<InviteLinksResponse>(`/lists/${listInfo.id}/invites`),
      ]);

      setSharedMembers(loadedMembers.members);
      setMemberDrafts(buildMemberDrafts(loadedMembers.members));
      setInviteLinks(loadedInvites.invites.filter((invite) => invite.is_active));

      const userIds = Array.from(new Set(loadedMembers.members.map((member) => member.user_id)));
      if (userIds.length > 0) {
        const profileResponses = await Promise.allSettled(
          userIds.map((userId) => api.get<UserProfile>(`/profiles/${userId}`)),
        );

        const loadedProfiles: Record<string, UserProfile> = {};
        profileResponses.forEach((response) => {
          if (response.status === "fulfilled") {
            loadedProfiles[response.value.id] = response.value;
          }
        });

        setProfilesById((current) => ({ ...current, ...loadedProfiles }));
      }
    } catch (accessError) {
      setError(accessError instanceof Error ? accessError.message : "Не удалось загрузить доступы");
    } finally {
      setIsAccessLoading(false);
    }
  };

  const handleOpenAccessModal = () => {
    setIsAccessModalOpen(true);
    setSearchResults([]);
    setSearchUsersQuery("");
    void loadAccessSettings();
  };

  const handleSearchUsers = async () => {
    const trimmedQuery = searchUsersQuery.trim();
    if (!trimmedQuery) {
      setSearchResults([]);
      return;
    }

    setIsSearchingUsers(true);
    setError(null);

    try {
      const response = await api.get<FollowingListResponse>(
        `/profiles/search?q=${encodeURIComponent(trimmedQuery)}`,
      );
      const existingIds = new Set(sharedMembers.map((member) => member.user_id));

      setSearchResults(
        response.users.filter((user) => user.id !== currentUserId && !existingIds.has(user.id)),
      );
      setProfilesById((current) => {
        const next = { ...current };
        response.users.forEach((user) => {
          next[user.id] = user;
        });
        return next;
      });
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Не удалось найти пользователей");
    } finally {
      setIsSearchingUsers(false);
    }
  };

  const handleShareWithUser = async (user: UserProfile) => {
    if (!listInfo) {
      return;
    }

    setIsSharingUserId(user.id);
    setError(null);

    try {
      const createdMembership = await api.post<ListMember>(`/lists/${listInfo.id}/shares/users`, {
        user_id: user.id,
        can_add: shareCanAdd,
        can_remove: false,
      });

      setSharedMembers((current) => {
        const withoutSameUser = current.filter((member) => member.user_id !== createdMembership.user_id);
        return [createdMembership, ...withoutSameUser];
      });
      setMemberDrafts((current) => ({
        ...current,
        [createdMembership.user_id]: {
          can_add: createdMembership.can_add,
        },
      }));
      setSearchResults((current) => current.filter((candidate) => candidate.id !== user.id));
      setProfilesById((current) => ({
        ...current,
        [user.id]: user,
      }));
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "Не удалось выдать доступ");
    } finally {
      setIsSharingUserId(null);
    }
  };

  const handleSaveMemberRights = async (member: ListMember) => {
    if (!listInfo) {
      return;
    }

    const draft = memberDrafts[member.user_id];
    if (!draft) {
      return;
    }

    setIsSavingMemberUserId(member.user_id);
    setError(null);

    try {
      const updatedMembership = await api.post<ListMember>(`/lists/${listInfo.id}/shares/users`, {
        user_id: member.user_id,
        can_add: draft.can_add,
        can_remove: false,
      });

      setSharedMembers((current) =>
        current.map((currentMember) =>
          currentMember.user_id === updatedMembership.user_id ? updatedMembership : currentMember,
        ),
      );
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Не удалось обновить права");
    } finally {
      setIsSavingMemberUserId(null);
    }
  };

  const handleRemoveSharedUser = async (userId: string) => {
    if (!listInfo) {
      return;
    }

    setIsRemovingMemberUserId(userId);
    setError(null);

    try {
      await api.delete(`/lists/${listInfo.id}/shares/users/${userId}`);
      setSharedMembers((current) => current.filter((member) => member.user_id !== userId));
      setMemberDrafts((current) => {
        const next = { ...current };
        delete next[userId];
        return next;
      });
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Не удалось удалить доступ");
    } finally {
      setIsRemovingMemberUserId(null);
    }
  };

  const createInviteUrl = (token: string): string => {
    if (!listInfo) {
      return "";
    }
    return `${window.location.origin}${getListPath(listInfo.id)}?invite=${encodeURIComponent(token)}`;
  };

  const copyInviteUrl = async (invite: InviteLink) => {
    const inviteUrl = createInviteUrl(invite.token);
    if (!inviteUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInviteId(invite.id);
      window.setTimeout(() => {
        setCopiedInviteId((current) => (current === invite.id ? null : current));
      }, 1200);
    } catch {
      setError("Не удалось скопировать ссылку");
    }
  };

  const handleCreateInvite = async () => {
    if (!listInfo) {
      return;
    }

    setIsCreatingInvite(true);
    setError(null);

    try {
      const createdInvite = await api.post<InviteLink>(`/lists/${listInfo.id}/invites`, {
        can_add: inviteCanAdd,
        can_remove: false,
      });
      setInviteLinks((current) => [createdInvite, ...current]);
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Не удалось создать ссылку");
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleDeleteInvite = async (inviteId: string) => {
    if (!listInfo) {
      return;
    }

    setIsDeletingInviteId(inviteId);
    setError(null);

    try {
      await api.delete(`/lists/${listInfo.id}/invites/${inviteId}`);
      setInviteLinks((current) => current.filter((invite) => invite.id !== inviteId));
    } catch (deleteInviteError) {
      setError(
        deleteInviteError instanceof Error
          ? deleteInviteError.message
          : "Не удалось удалить ссылку",
      );
    } finally {
      setIsDeletingInviteId(null);
    }
  };

  const handleToggleVisibility = async () => {
    if (!listInfo) {
      return;
    }

    const nextVisibility = !listInfo.is_public;
    const toggled = await rootStore.listsStore.toggleListSharing(listInfo);
    if (toggled) {
      setListInfo((current) => (current ? { ...current, is_public: nextVisibility } : current));
    }
  };

  return (
    <section className="space-y-6">
      {isLoading ? (
        <>
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-[360px] w-full" />
        </>
      ) : listInfo ? (
        <>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold md:text-3xl">{listInfo.name}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-muted-foreground text-sm">Элементов: {listInfo.items_count}</p>
              {isOwnList ? (
                <>
                  <Button
                    variant={listInfo.is_public ? "secondary" : "outline"}
                    disabled={isListActionPending}
                    onClick={() => void handleToggleVisibility()}
                  >
                    {listInfo.is_public ? "Публичный" : "Приватный"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleOpenAccessModal}
                  >
                    <Settings2 />
                    Доступы
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isListActionPending}
                    onClick={() => setIsRenameModalOpen(true)}
                  >
                    Переименовать
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={isListActionPending}
                    onClick={() => void handleDeleteList()}
                  >
                    Удалить
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          {isAuthenticated && listInfo.can_add ? (
            <Card>
              <CardHeader>
                <CardTitle>Добавить элемент по ссылке</CardTitle>
                <CardDescription>
                  Поддерживаются Steam и Curseforge modpack ссылки
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 md:flex-row">
                <Input
                  value={newItemUrl}
                  onChange={(event) => setNewItemUrl(event.target.value)}
                  placeholder="Вставьте ссылку на элемент"
                />
                <Button onClick={() => void handleAddItem()} disabled={isSubmittingItem}>
                  {isSubmittingItem ? "Добавляем..." : "Добавить"}
                </Button>
              </CardContent>
            </Card>
          ) : isAuthenticated ? (
            <Card>
              <CardContent className="text-muted-foreground py-6 text-sm">
                У вас нет прав добавлять элементы в этот список.
              </CardContent>
            </Card>
          ) : null}
          
          {items.length > 0
            ? items.map((item) => (
                <ListItemCard
                  key={item.id}
                  item={item}
                  addedByLabel={addedByUsernames[item.added_by_user_id]
                    ? `@${addedByUsernames[item.added_by_user_id]}`
                    : item.added_by_user_id}
                  isAuthenticated={isAuthenticated}
                  canDelete={Boolean(
                    isAuthenticated
                    && currentUserId
                    && (isOwnList || currentUserId === item.added_by_user_id),
                  )}
                  onVote={handleVote}
                  onOpenVotes={openVotes}
                  onAddToMyList={openAddToMyList}
                  onDelete={handleDeleteItem}
                />
              ))
            : null}
        </>
      ) : (
        <Card>
          <CardContent className="text-destructive py-6 text-sm">
            {error ?? "Список не найден"}
          </CardContent>
        </Card>
      )}

      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      <VotersModal
        isOpen={votesModalItemId !== null}
        data={votes}
        isLoading={isVotesLoading}
        onClose={() => setVotesModalItemId(null)}
      />

      <AddToMyListModal
        isOpen={addTargetItem !== null}
        title={addTargetItem?.url ?? ""}
        lists={[...myLists.filter((list) => list.id !== listId)]}
        selectedListId={selectedListId}
        isSubmitting={isAddingToList}
        onSelect={setSelectedListId}
        onSubmit={() => void handleAddToMyList()}
        onClose={() => setAddTargetItem(null)}
      />

      {isRenameModalOpen && listInfo ? (
        <ListNameModal
          title="Переименовать список"
          description="Укажите новое название."
          submitLabel="Сохранить"
          initialName={listInfo.name}
          isSubmitting={isListActionPending}
          onSubmit={handleRenameList}
          onClose={() => setIsRenameModalOpen(false)}
        />
      ) : null}

      {isAccessModalOpen && listInfo ? (
        <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <Card className="w-full max-w-4xl">
            <CardHeader>
              <CardTitle>Управление доступами</CardTitle>
              <CardDescription>
                Выдавайте права конкретным пользователям и создавайте многоразовые ссылки-приглашения.
              </CardDescription>
            </CardHeader>

            <CardContent className="grid max-h-[75vh] gap-5 overflow-y-auto">
              {isAccessLoading ? (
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
                          onChange={(event) => setSearchUsersQuery(event.target.value)}
                          placeholder="Введите username"
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void handleSearchUsers();
                            }
                          }}
                        />
                        <Button
                          variant="outline"
                          disabled={isSearchingUsers}
                          onClick={() => void handleSearchUsers()}
                        >
                          {isSearchingUsers ? "Ищем..." : "Найти"}
                        </Button>
                      </div>

                      <div className="flex flex-wrap gap-4 rounded-xl border p-3">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={shareCanAdd}
                            onChange={(event) => setShareCanAdd(event.target.checked)}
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
                                onClick={() => void handleShareWithUser(user)}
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
                                      setMemberDrafts((current) => ({
                                        ...current,
                                        [member.user_id]: {
                                          ...draft,
                                          can_add: event.target.checked,
                                        },
                                      }))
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
                                  onClick={() => void handleSaveMemberRights(member)}
                                >
                                  {isSavingMemberUserId === member.user_id ? "Сохраняем..." : "Сохранить"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={isRemovingMemberUserId === member.user_id}
                                  onClick={() => void handleRemoveSharedUser(member.user_id)}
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
                            onChange={(event) => setInviteCanAdd(event.target.checked)}
                          />
                          Может добавлять
                        </label>
                        <Button disabled={isCreatingInvite} onClick={() => void handleCreateInvite()}>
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
                                    onClick={() => void copyInviteUrl(invite)}
                                  >
                                    <Copy />
                                    {copiedInviteId === invite.id ? "Скопировано" : "Копировать"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={isDeletingInviteId === invite.id}
                                    onClick={() => void handleDeleteInvite(invite.id)}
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
                <Button variant="outline" onClick={() => setIsAccessModalOpen(false)}>
                  Закрыть
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </section>
  );
}
