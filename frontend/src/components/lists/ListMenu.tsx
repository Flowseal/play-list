import { ActionMenu } from "@/components/ui/ActionMenu";
import type { ListSummary } from "@/types/api";
import { Globe2, LockKeyhole, Pencil, Trash2 } from "lucide-react";

export function ListMenu({
  list,
  pending,
  onRename,
  onToggle,
  onDelete,
}: {
  list: ListSummary;
  pending: boolean;
  onRename: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <ActionMenu
      label={`Действия со списком «${list.name}»`}
      disabled={pending}
      actions={[
        { label: "Переименовать", icon: Pencil, onSelect: onRename },
        {
          label: list.is_public ? "Сделать приватным" : "Сделать публичным",
          icon: list.is_public ? LockKeyhole : Globe2,
          onSelect: onToggle,
        },
        { label: "Удалить список", icon: Trash2, onSelect: onDelete, destructive: true },
      ]}
    />
  );
}
