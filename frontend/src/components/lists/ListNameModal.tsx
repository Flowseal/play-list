import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rootStore } from "@/stores/root-store";
import { Dialog } from "radix-ui";
import { useState } from "react";

type ListNameModalProps = {
  title: string;
  submitLabel: string;
  initialName: string;
  isSubmitting: boolean;
  onSubmit: (name: string) => Promise<boolean>;
  onClose: () => void;
};

export function ListNameModal({
  title,
  submitLabel,
  initialName,
  isSubmitting,
  onSubmit,
  onClose,
}: ListNameModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className="bg-card fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl p-6 shadow-xl"
        >
          <Dialog.Title className="mb-5 text-xl font-semibold">{title}</Dialog.Title>
          <form
            className="space-y-5"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await onSubmit(name.trim())) onClose();
              else setError(rootStore.listsStore.error ?? "Не удалось сохранить список");
            }}
          >
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Название списка"
              aria-label="Название списка"
              maxLength={120}
            />
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button disabled={isSubmitting} type="button" variant="outline">
                  Отмена
                </Button>
              </Dialog.Close>
              <Button type="submit" disabled={isSubmitting || !name.trim()}>
                {isSubmitting ? "Сохраняем…" : submitLabel}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
