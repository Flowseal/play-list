import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useState, type FormEvent } from "react";

type ListNameModalProps = {
  title: string;
  description: string;
  submitLabel: string;
  initialName: string;
  isSubmitting: boolean;
  onSubmit: (name: string) => Promise<boolean>;
  onClose: () => void;
};

export function ListNameModal({
  title,
  description,
  submitLabel,
  initialName,
  isSubmitting,
  onSubmit,
  onClose,
}: ListNameModalProps) {
  const [name, setName] = useState(initialName);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const completed = await onSubmit(name);
    if (completed) {
      onClose();
    }
  };

  return (
    <div className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              placeholder="Название списка"
              maxLength={120}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Отмена</Button>
              <Button type="submit" disabled={isSubmitting || name.trim().length === 0}>
                {isSubmitting ? "Сохраняем..." : submitLabel}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}