import * as React from "react";

import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> { }

/**
 * While a number is being typed, the field shows exactly what the person typed. Many forms turn the
 * text into a number on every key, and without this an emptied field jumped back to 0 under the cursor:
 * writing 24 over an 8 ended up as 124, and 12.50 as 012.50.
 */
function useNumberDraft({ type, value, onChange, onBlur }: InputProps) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const typing = React.useRef(false);
  const lastValue = React.useRef(value);
  const active = type === "number" && value !== undefined;

  React.useEffect(() => {
    if (!Object.is(lastValue.current, value)) {
      lastValue.current = value;
      // The form changed the number on its own (another field, a reset): that is what counts now
      if (!typing.current && draft !== null && Number(draft) !== Number(value)) setDraft(null);
    }
    typing.current = false;
  });

  if (!active) return { value, onChange, onBlur };

  return {
    // As text, because 0650 and 650 are the same number and the zero would stay on screen
    value: draft ?? (typeof value === 'number' ? String(value) : value),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      typing.current = true;
      setDraft(event.target.value);
      onChange?.(event);
    },
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      setDraft(null);
      onBlur?.(event);
    },
  };
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, value, onChange, onBlur, ...props }, ref) => {
    const field = useNumberDraft({ type, value, onChange, onBlur });

    return (
      <input
        type={type}
        className={cn(
          "flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 sm:focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200 hover:border-ring/50",
          className
        )}
        ref={ref}
        {...props}
        {...field}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
