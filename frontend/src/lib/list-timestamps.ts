import type { ListItem } from "@/types/api";

const LIST_LAST_VIEWED_AT_KEY_PREFIX = "list-last-viewed-at:";

export const getListLastViewedAtKey = (listId: string): string =>
  `${LIST_LAST_VIEWED_AT_KEY_PREFIX}${listId}`;

const normalizeDateString = (value: string): string => {
  const trimmed = value.trim().replace(" ", "T");
  const match = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/,
  );

  if (!match) {
    return trimmed;
  }

  const base = match[1];
  const fraction = match[2] ? match[2].slice(0, 4) : "";
  const timezone = match[3] ?? "Z";
  return `${base}${fraction}${timezone}`;
};

export const toTimestamp = (value: string | null | undefined): number => {
  if (!value) {
    return 0;
  }

  const timestamp = Date.parse(normalizeDateString(value));
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

export const getItemUpdatedTimestamp = (item: ListItem): number => {
  const updatedTimestamp = toTimestamp(item.updated_at);
  if (updatedTimestamp > 0) {
    return updatedTimestamp;
  }
  return toTimestamp(item.created_at);
};
