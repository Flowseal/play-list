import { useState } from "react";
import { api, ApiError } from "@/lib/api";

// A filter change replaces the feed, but a save can finish after the new
// membership response. Retain confirmed writes for this search session.
export function useListActions() {
  const [added, setAdded] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async (url: string, id: string) => {
    if (pending.has(url)) return;
    setPending((previous) => new Set(previous).add(url));
    setErrors((previous) => ({ ...previous, [url]: "" }));
    try {
      await api.post(`/lists/${id}/items`, { url });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) {
        setErrors((previous) => ({ ...previous, [url]: "Не удалось добавить. Выберите список ещё раз." }));
        return;
      }
    } finally {
      setPending((previous) => {
        const next = new Set(previous);
        next.delete(url);
        return next;
      });
    }
    setAdded((previous) => ({ ...previous, [url]: [...(previous[url] || []), id] }));
  };

  return { added, pending, errors, save };
}
