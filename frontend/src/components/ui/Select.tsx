import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative inline-flex min-w-0 items-center">
      <select
        className={cn(
          "h-9 w-full min-w-0 appearance-none rounded-lg border border-input bg-background pr-9 pl-3 text-sm",
          className,
        )}
        {...props}
      />
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 size-4" />
    </span>
  );
}
