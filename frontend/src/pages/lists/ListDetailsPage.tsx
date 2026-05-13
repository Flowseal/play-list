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
import { getItemUpdatedTimestamp, getListLastViewedAtKey, toTimestamp } from "@/lib/list-timestamps";
import { getListPath, PENDING_INVITE_REDIRECT_KEY, RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type {
  FollowingListResponse,
  ItemNotifyCandidatesResponse,
  ItemNotifyRequest,
  ItemNotifyResponse,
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
  VoteUser,
} from "@/types/api";
import {
  AccessSettingsModal,
  AddToMyListModal,
  buildMemberDrafts,
  InviteAuthRequiredModal,
  ListItemCard,
  NotifyRecipientsModal,
  type MemberDraft,
  VotersModal,
} from "@/pages/lists/list-details/ListDetailsPageParts";
import { ChevronDown, ChevronUp, Settings2 } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

const LIST_LAST_VIEWED_UPDATE_DELAY_MS = 5_000;
const PLAYER_TAG_KEYWORDS = ["игрок", "кооп", "ммо", "player", "coop", "mmo", "pvp", "pve"];

type SortMode = "date_added" | "likes" | "rating";
type SourceType = "steam" | "modpack" | "other";
type TagMatchMode = "or" | "and";

const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  steam: "Steam",
  modpack: "Modpack",
  other: "Other",
};

const inferSourceType = (item: ListItem): SourceType => {
  if (item.metadata?.source_type) {
    return item.metadata.source_type;
  }

  if (item.url.startsWith("https://store.steampowered.com/app/")) {
    return "steam";
  }
  if (item.url.startsWith("https://www.curseforge.com/minecraft/modpacks/")) {
    return "modpack";
  }
  return "other";
};

const normalizeTag = (tag: string) => tag.trim().toLowerCase();

const isPlayerRelatedTag = (tag: string): boolean => {
  const normalized = normalizeTag(tag);
  return PLAYER_TAG_KEYWORDS.some((keyword) => normalized.includes(keyword));
};

const getItemRating = (item: ListItem): number => {
  const sourceType = inferSourceType(item);
  if (sourceType === "steam") {
    return item.metadata?.steam_reviews_percent ?? 0;
  }
  if (sourceType === "modpack") {
    return item.metadata?.modpack_downloads ?? 0;
  }
  return 0;
};

const matchesCategoryTags = (
  itemTags: string[],
  selectedTags: string[],
  mode: TagMatchMode,
): boolean => {
  if (selectedTags.length === 0) {
    return true;
  }

  const normalizedItemTags = new Set(itemTags.map(normalizeTag));
  const checks = selectedTags.map((selectedTag) => normalizedItemTags.has(normalizeTag(selectedTag)));

  return mode === "and" ? checks.every(Boolean) : checks.some(Boolean);
};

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
  const [isInviteAuthModalOpen, setIsInviteAuthModalOpen] = useState(false);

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
  const [lastViewedAtTimestamp, setLastViewedAtTimestamp] = useState<number | null>(null);
  const [notifyingItemIds, setNotifyingItemIds] = useState<Set<string>>(new Set());
  const [isNotifyRecipientsModalOpen, setIsNotifyRecipientsModalOpen] = useState(false);
  const [notifyTargetItem, setNotifyTargetItem] = useState<ListItem | null>(null);
  const [notifyRecipientsQuery, setNotifyRecipientsQuery] = useState("");
  const [notifySuggestedUsers, setNotifySuggestedUsers] = useState<VoteUser[]>([]);
  const [notifySearchUsers, setNotifySearchUsers] = useState<VoteUser[]>([]);
  const [selectedNotifyUsers, setSelectedNotifyUsers] = useState<VoteUser[]>([]);
  const [isSearchingNotifyUsers, setIsSearchingNotifyUsers] = useState(false);
  const [isSubmittingSelectedNotify, setIsSubmittingSelectedNotify] = useState(false);
  const [notifyToast, setNotifyToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("date_added");
  const [selectedSourceType, setSelectedSourceType] = useState<SourceType | null>(null);
  const [selectedPlayerTags, setSelectedPlayerTags] = useState<string[]>([]);
  const [selectedGenreTags, setSelectedGenreTags] = useState<string[]>([]);
  const [playerTagMode, setPlayerTagMode] = useState<TagMatchMode>("or");
  const [genreTagMode, setGenreTagMode] = useState<TagMatchMode>("or");
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);

  const isOwnList = listInfo?.owner_id === currentUserId;
  const isListActionPending = useStoreValue(() =>
    listInfo ? rootStore.listsStore.isListActionPending(listInfo.id) : false,
  );
  const inviteToken = searchParams.get("invite")?.trim() ?? "";

  const sourceTypeOptions = useMemo(() => {
    const options = Array.from(new Set(items.map(inferSourceType)));
    return options.sort((left, right) => SOURCE_TYPE_LABELS[left].localeCompare(SOURCE_TYPE_LABELS[right], "ru"));
  }, [items]);

  const effectiveSourceType = useMemo(() => {
    if (sourceTypeOptions.length === 1) {
      return sourceTypeOptions[0];
    }
    return selectedSourceType;
  }, [selectedSourceType, sourceTypeOptions]);

  const sourceFilteredItems = useMemo(() => {
    if (!effectiveSourceType) {
      return [];
    }
    return items.filter((item) => inferSourceType(item) === effectiveSourceType);
  }, [effectiveSourceType, items]);

  const availablePlayerTags = useMemo(() => {
    const unique = new Map<string, string>();
    sourceFilteredItems.forEach((item) => {
      const tags = item.metadata?.tags ?? [];
      tags.forEach((tag) => {
        if (!isPlayerRelatedTag(tag)) {
          return;
        }
        const key = normalizeTag(tag);
        if (!key || unique.has(key)) {
          return;
        }
        unique.set(key, tag);
      });
    });
    return Array.from(unique.values()).sort((left, right) => left.localeCompare(right, "ru"));
  }, [sourceFilteredItems]);

  const availableGenreTags = useMemo(() => {
    const unique = new Map<string, string>();
    sourceFilteredItems.forEach((item) => {
      const tags = item.metadata?.tags ?? [];
      tags.forEach((tag) => {
        if (isPlayerRelatedTag(tag)) {
          return;
        }
        const key = normalizeTag(tag);
        if (!key || unique.has(key)) {
          return;
        }
        unique.set(key, tag);
      });
    });
    return Array.from(unique.values()).sort((left, right) => left.localeCompare(right, "ru"));
  }, [sourceFilteredItems]);

  const filteredItems = useMemo(() => {
    return sourceFilteredItems.filter((item) => {
      const tags = item.metadata?.tags ?? [];
      const playerTags = tags.filter((tag) => isPlayerRelatedTag(tag));
      const genreTags = tags.filter((tag) => !isPlayerRelatedTag(tag));

      const matchesPlayers = matchesCategoryTags(playerTags, selectedPlayerTags, playerTagMode);
      const matchesGenres = matchesCategoryTags(genreTags, selectedGenreTags, genreTagMode);

      return matchesPlayers && matchesGenres;
    });
  }, [sourceFilteredItems, selectedPlayerTags, playerTagMode, selectedGenreTags, genreTagMode]);

  const sortedItems = useMemo(() => {
    const next = [...filteredItems];
    if (sortMode === "likes") {
      return next.sort((left, right) => right.likes - left.likes);
    }
    if (sortMode === "rating") {
      return next.sort((left, right) => getItemRating(right) - getItemRating(left));
    }
    return next.sort((left, right) => toTimestamp(right.created_at) - toTimestamp(left.created_at));
  }, [filteredItems, sortMode]);

  const firstSeenItemIndex = useMemo(() => {
    if (lastViewedAtTimestamp === null) {
      return -1;
    }

    return sortedItems.findIndex((item) => getItemUpdatedTimestamp(item) <= lastViewedAtTimestamp);
  }, [lastViewedAtTimestamp, sortedItems]);

  const showSeenDivider = sortMode === "date_added" && firstSeenItemIndex > 0;

  const toggleTagSelection = (
    tag: string,
    setState: Dispatch<SetStateAction<string[]>>,
  ) => {
    setState((current) => {
      const exists = current.some((currentTag) => normalizeTag(currentTag) === normalizeTag(tag));
      if (exists) {
        return current.filter((currentTag) => normalizeTag(currentTag) !== normalizeTag(tag));
      }
      return [...current, tag];
    });
  };

  const handleSourceTypeChange = (nextSourceType: SourceType) => {
    setSelectedSourceType(nextSourceType);
    setSelectedPlayerTags([]);
    setSelectedGenreTags([]);
    setPlayerTagMode("or");
    setGenreTagMode("or");
  };

  useEffect(() => {
    if (sourceTypeOptions.length === 1) {
      if (selectedSourceType !== sourceTypeOptions[0]) {
        setSelectedSourceType(sourceTypeOptions[0]);
      }
      return;
    }

    if (
      selectedSourceType
      && !sourceTypeOptions.includes(selectedSourceType)
    ) {
      setSelectedSourceType(null);
      setSelectedPlayerTags([]);
      setSelectedGenreTags([]);
      setPlayerTagMode("or");
      setGenreTagMode("or");
    }
  }, [sourceTypeOptions, selectedSourceType]);

  const loadNotifyCandidates = async (itemId: string, query: string) => {
    const response = await api.get<ItemNotifyCandidatesResponse>(
      `/lists/items/${itemId}/notify/candidates?q=${encodeURIComponent(query)}`,
    );

    setNotifySuggestedUsers(response.suggested_users);
    setNotifySearchUsers(response.users);
  };

  useEffect(() => {
    if (!notifyToast) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setNotifyToast(null);
    }, 2600);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [notifyToast]);

  useEffect(() => {
    if (!isNotifyRecipientsModalOpen || !notifyTargetItem) {
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      setIsSearchingNotifyUsers(true);

      try {
        await loadNotifyCandidates(notifyTargetItem.id, notifyRecipientsQuery.trim());
      } catch (searchError) {
        setError(
          searchError instanceof Error
            ? searchError.message
            : "Не удалось загрузить список пользователей",
        );
      } finally {
        setIsSearchingNotifyUsers(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isNotifyRecipientsModalOpen, notifyRecipientsQuery, notifyTargetItem]);

  useEffect(() => {
    if (!listId) {
      setLastViewedAtTimestamp(null);
      return;
    }

    const rawLastViewedAt = localStorage.getItem(getListLastViewedAtKey(listId));
    const parsedTimestamp = toTimestamp(rawLastViewedAt);
    setLastViewedAtTimestamp(parsedTimestamp > 0 ? parsedTimestamp : null);
  }, [listId]);

  useEffect(() => {
    if (!listId) {
      return;
    }

    let cancelled = false;
    let lastViewedTimeoutId: number | null = null;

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
        lastViewedTimeoutId = window.setTimeout(() => {
          if (cancelled) {
            return;
          }
          localStorage.setItem(getListLastViewedAtKey(listId), new Date().toISOString());
        }, LIST_LAST_VIEWED_UPDATE_DELAY_MS);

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
      if (lastViewedTimeoutId !== null) {
        window.clearTimeout(lastViewedTimeoutId);
      }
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

  useEffect(() => {
    if (inviteToken && !isAuthenticated) {
      setIsInviteAuthModalOpen(true);
      return;
    }

    setIsInviteAuthModalOpen(false);
  }, [inviteToken, isAuthenticated]);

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
      localStorage.setItem(getListLastViewedAtKey(listId!), new Date(Date.now() + 3000).toISOString());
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

  const sendNotifyForItem = async (item: ListItem, payload: ItemNotifyRequest) => {
    if (!isAuthenticated) {
      navigate(RoutePath.Auth);
      return;
    }

    setNotifyingItemIds((current) => {
      const next = new Set(current);
      next.add(item.id);
      return next;
    });

    try {
      const response = await api.post<ItemNotifyResponse>(`/lists/items/${item.id}/notify`, payload);
      if (response.sent_count > 0) {
        setNotifyToast({
          type: "success",
          message: `Уведомления отправлены: ${response.sent_count}`,
        });
      } else {
        setNotifyToast({
          type: "success",
          message: "Новых получателей не найдено",
        });
      }
    } catch (notifyError) {
      const message = notifyError instanceof Error
        ? notifyError.message
        : "Не удалось отправить уведомления";
      setError(message);
      setNotifyToast({
        type: "error",
        message,
      });
    } finally {
      setNotifyingItemIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleNotifyAll = async (item: ListItem) => {
    await sendNotifyForItem(item, { mode: "all" });
  };

  const handleOpenNotifyRecipientsModal = async (item: ListItem) => {
    setNotifyTargetItem(item);
    setNotifyRecipientsQuery("");
    setSelectedNotifyUsers([]);
    setNotifySearchUsers([]);
    setNotifySuggestedUsers([]);
    setIsNotifyRecipientsModalOpen(true);
  };

  const handleToggleNotifyUser = (user: VoteUser) => {
    setSelectedNotifyUsers((current) => {
      const alreadySelected = current.some((selected) => selected.id === user.id);
      if (alreadySelected) {
        return current.filter((selected) => selected.id !== user.id);
      }
      return [...current, user];
    });
  };

  const handleRemoveSelectedNotifyUser = (userId: string) => {
    setSelectedNotifyUsers((current) =>
      current.filter((selected) => selected.id !== userId),
    );
  };

  const handleSendSelectedNotify = async () => {
    if (!notifyTargetItem || selectedNotifyUsers.length === 0) {
      return;
    }

    setIsSubmittingSelectedNotify(true);

    try {
      await sendNotifyForItem(notifyTargetItem, {
        mode: "selected",
        recipient_user_ids: selectedNotifyUsers.map((user) => user.id),
      });
      setIsNotifyRecipientsModalOpen(false);
      setNotifyTargetItem(null);
      setSelectedNotifyUsers([]);
      setNotifySearchUsers([]);
      setNotifySuggestedUsers([]);
    } finally {
      setIsSubmittingSelectedNotify(false);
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
                  Поддерживаются Steam и Curseforge-modpack ссылки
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

          {items.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Фильтры и сортировка</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <p className="text-sm font-medium">Сортировка</p>
                  <select
                    value={sortMode}
                    onChange={(event) => setSortMode(event.target.value as SortMode)}
                    className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-sm focus-visible:ring-1 focus-visible:outline-none md:w-[280px]"
                  >
                    <option value="date_added">По дате добавления</option>
                    <option value="likes">По кол-ву лайков</option>
                    <option value="rating">По рейтингу</option>
                  </select>
                </div>

                <div className="border-border border-t" />

                <Button
                  size="lg"
                  variant="ghost"
                  className="w-full justify-between px-0 hover:bg-muted/0 dark:hover:bg-muted/0"
                  onClick={() => setIsFiltersExpanded((current) => !current)}
                >
                  <span>Фильтрация</span>
                  {isFiltersExpanded ? <ChevronUp /> : <ChevronDown />}
                </Button>

                {isFiltersExpanded ? (
                  <>
                    {sourceTypeOptions.length > 1 ? (
                      <div className="space-y-2">
                        <p className="text-sm font-medium">Тип (source_type)</p>
                        <div className="flex flex-wrap gap-2">
                          {sourceTypeOptions.map((sourceType) => (
                            <Button
                              key={sourceType}
                              size="sm"
                              variant={selectedSourceType === sourceType ? "default" : "outline"}
                              onClick={() => handleSourceTypeChange(sourceType)}
                            >
                              {SOURCE_TYPE_LABELS[sourceType]}
                            </Button>
                          ))}
                        </div>
                        {!selectedSourceType ? (
                          <p className="text-muted-foreground text-xs">
                            Сначала выберите тип, чтобы открыть фильтры тегов.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {effectiveSourceType ? (
                      <>
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium">Теги по игрокам</p>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPlayerTagMode((current) => (current === "and" ? "or" : "and"))}
                            >
                              {playerTagMode.toUpperCase()}
                            </Button>
                          </div>

                          {availablePlayerTags.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {availablePlayerTags.map((tag) => {
                                const isSelected = selectedPlayerTags.some(
                                  (currentTag) => normalizeTag(currentTag) === normalizeTag(tag),
                                );
                                return (
                                  <Button
                                    key={tag}
                                    size="sm"
                                    variant={isSelected ? "default" : "outline"}
                                    onClick={() => toggleTagSelection(tag, setSelectedPlayerTags)}
                                  >
                                    {tag}
                                  </Button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-muted-foreground text-xs">Теги не найдены.</p>
                          )}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium">Жанры</p>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setGenreTagMode((current) => (current === "and" ? "or" : "and"))}
                            >
                              {genreTagMode.toUpperCase()}
                            </Button>
                          </div>

                          {availableGenreTags.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {availableGenreTags.map((tag) => {
                                const isSelected = selectedGenreTags.some(
                                  (currentTag) => normalizeTag(currentTag) === normalizeTag(tag),
                                );
                                return (
                                  <Button
                                    key={tag}
                                    size="sm"
                                    variant={isSelected ? "default" : "outline"}
                                    onClick={() => toggleTagSelection(tag, setSelectedGenreTags)}
                                  >
                                    {tag}
                                  </Button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-muted-foreground text-xs">Теги не найдены.</p>
                          )}
                        </div>
                      </>
                    ) : null}
                  </>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {error ? <p className="text-destructive text-sm">{error}</p> : null}

          {sortedItems.length > 0
            ? sortedItems.map((item, index) => (
                <Fragment key={item.id}>
                  {showSeenDivider && index === firstSeenItemIndex ? (
                    <div className="relative py-2">
                      <div className="border-border border-t border-dashed" />
                      <span className="bg-background text-muted-foreground absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-3 text-xs font-medium whitespace-nowrap">
                        Уже видели
                      </span>
                    </div>
                  ) : null}

                  <ListItemCard
                    item={item}
                    addedByLabel={addedByUsernames[item.added_by_user_id]
                      ? `@${addedByUsernames[item.added_by_user_id]}`
                      : item.added_by_user_id}
                    isAuthenticated={isAuthenticated}
                    canNotify={Boolean(isAuthenticated && listInfo?.can_add)}
                    isNotifying={notifyingItemIds.has(item.id)}
                    canDelete={Boolean(
                      isAuthenticated
                      && currentUserId
                      && (isOwnList || currentUserId === item.added_by_user_id),
                    )}
                    onVote={handleVote}
                    onOpenVotes={openVotes}
                    onNotifyAll={handleNotifyAll}
                    onOpenNotifySelect={handleOpenNotifyRecipientsModal}
                    onAddToMyList={openAddToMyList}
                    onDelete={handleDeleteItem}
                  />
                </Fragment>
              ))
            : items.length > 0 ? (
              <Card>
                <CardContent className="text-muted-foreground py-6 text-sm">
                  По текущим фильтрам элементов не найдено.
                </CardContent>
              </Card>
            ) : null}

          {notifyToast ? (
            <div
              className={[
                "fixed right-4 bottom-4 z-50 rounded-xl border px-4 py-2 text-sm shadow-lg",
                notifyToast.type === "success"
                  ? "border-emerald-500/40 bg-emerald-600/90 text-emerald-50"
                  : "border-red-500/40 bg-red-600/90 text-red-50",
              ].join(" ")}
            >
              {notifyToast.message}
            </div>
          ) : null}
        </>
      ) : (
        <Card>
          <CardContent className="text-destructive py-6 text-sm">
            {error ?? "Список не найден"}
          </CardContent>
        </Card>
      )}

      <VotersModal
        isOpen={votesModalItemId !== null}
        data={votes}
        isLoading={isVotesLoading}
        onClose={() => setVotesModalItemId(null)}
      />

      <AddToMyListModal
        isOpen={addTargetItem !== null}
        title={addTargetItem?.metadata?.name ?? ""}
        lists={[...myLists.filter((list) => list.id !== listId)]}
        selectedListId={selectedListId}
        isSubmitting={isAddingToList}
        onSelect={setSelectedListId}
        onSubmit={() => void handleAddToMyList()}
        onClose={() => setAddTargetItem(null)}
      />

      <NotifyRecipientsModal
        isOpen={isNotifyRecipientsModalOpen}
        query={notifyRecipientsQuery}
        isSearching={isSearchingNotifyUsers}
        suggestedUsers={notifySuggestedUsers}
        searchUsers={notifySearchUsers}
        selectedUsers={selectedNotifyUsers}
        isSubmitting={isSubmittingSelectedNotify}
        onQueryChange={setNotifyRecipientsQuery}
        onToggleUser={handleToggleNotifyUser}
        onRemoveSelected={handleRemoveSelectedNotifyUser}
        onSubmit={handleSendSelectedNotify}
        onClose={() => {
          setIsNotifyRecipientsModalOpen(false);
          setNotifyTargetItem(null);
        }}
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

      <AccessSettingsModal
        isOpen={isAccessModalOpen && Boolean(listInfo)}
        isLoading={isAccessLoading}
        searchUsersQuery={searchUsersQuery}
        onSearchUsersQueryChange={setSearchUsersQuery}
        onSearchUsers={handleSearchUsers}
        isSearchingUsers={isSearchingUsers}
        shareCanAdd={shareCanAdd}
        onShareCanAddChange={setShareCanAdd}
        searchResults={searchResults}
        isSharingUserId={isSharingUserId}
        onShareWithUser={handleShareWithUser}
        sharedMembers={sharedMembers}
        profilesById={profilesById}
        memberDrafts={memberDrafts}
        onMemberCanAddChange={(userId, value) =>
          setMemberDrafts((current) => ({
            ...current,
            [userId]: {
              ...(current[userId] ?? { can_add: false }),
              can_add: value,
            },
          }))
        }
        isSavingMemberUserId={isSavingMemberUserId}
        onSaveMemberRights={handleSaveMemberRights}
        isRemovingMemberUserId={isRemovingMemberUserId}
        onRemoveSharedUser={handleRemoveSharedUser}
        inviteCanAdd={inviteCanAdd}
        onInviteCanAddChange={setInviteCanAdd}
        isCreatingInvite={isCreatingInvite}
        onCreateInvite={handleCreateInvite}
        inviteLinks={inviteLinks}
        createInviteUrl={createInviteUrl}
        copiedInviteId={copiedInviteId}
        onCopyInvite={copyInviteUrl}
        isDeletingInviteId={isDeletingInviteId}
        onDeleteInvite={handleDeleteInvite}
        onClose={() => setIsAccessModalOpen(false)}
      />

      <InviteAuthRequiredModal
        isOpen={Boolean(inviteToken) && !isAuthenticated && isInviteAuthModalOpen}
        onAuth={() => {
          if (listId && inviteToken) {
            localStorage.setItem(
              PENDING_INVITE_REDIRECT_KEY,
              `${getListPath(listId)}?invite=${encodeURIComponent(inviteToken)}`,
            );
          }
          navigate(RoutePath.Auth);
        }}
        onClose={() => setIsInviteAuthModalOpen(false)}
      />
    </section>
  );
}
