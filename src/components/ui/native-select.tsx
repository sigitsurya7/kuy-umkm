import * as React from "react";
import { cn } from "cn";

/**
 * Styled native <select>. Used for plain option lists in forms: it is fully
 * accessible, works with react-hook-form's register(), and behaves well on
 * mobile pickers.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-9 max-md:h-11 max-md:px-3 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 shadow-xs hover:border-foreground/25 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
