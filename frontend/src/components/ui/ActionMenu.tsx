import { Button } from "@/components/ui/button";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";

type MenuAction = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
};

export function ActionMenu({
  label,
  actions,
  icon: Icon = Ellipsis,
  disabled,
  className,
  text,
}: {
  label: string;
  actions: MenuAction[];
  icon?: LucideIcon;
  disabled?: boolean;
  className?: string;
  text?: string;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label={label}
          title={label}
          disabled={disabled}
          className={className}
        >
          <Icon className="size-5" />
          {text && (
            <span className="hidden truncate motion-safe:transition-opacity motion-safe:duration-200 lg:block">
              {text}
            </span>
          )}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="bg-popover text-popover-foreground z-50 min-w-48 rounded-xl p-1.5 shadow-lg shadow-overlay/25 ring-1 ring-border"
        >
          {actions.map(({ label, icon: ItemIcon, onSelect, destructive }) => (
            <DropdownMenu.Item
              key={label}
              onSelect={onSelect}
              data-destructive={destructive || undefined}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm outline-none data-highlighted:bg-accent data-destructive:text-destructive data-destructive:data-highlighted:bg-destructive/10"
            >
              <ItemIcon className="size-4" />
              {label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
