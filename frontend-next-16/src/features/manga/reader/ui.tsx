"use client";

// Small building blocks of the reader chrome, in the design system's styles.

import { useEffect, useRef, type ComponentType, type ReactNode, type SVGProps } from "react";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** A popover anchored to its (relative) parent; outside click and Escape close it. */
export function Popover({
  open,
  onClose,
  children,
  align = "right",
  placement = "below",
  className = "w-64",
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  placement?: "below" | "above";
  className?: string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest("[data-popover-anchor]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={`absolute z-30 max-h-[70vh] overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-xl dark:border-[#4c566a] dark:bg-[#3b4252] ${
        placement === "below" ? "top-full mt-1.5" : "bottom-full mb-1.5"
      } ${align === "right" ? "right-0" : "left-0"} ${className}`}
    >
      {children}
    </div>
  );
}

export function MenuItem({
  icon: IconEl,
  label,
  hint,
  kbd,
  onClick,
  disabled,
  active,
}: {
  icon?: Icon;
  label: ReactNode;
  hint?: ReactNode;
  kbd?: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? "bg-indigo-50 text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]"
          : "text-gray-700 hover:bg-gray-50 dark:text-[#d8dee9] dark:hover:bg-[#434c5e]"
      }`}
    >
      {IconEl && <IconEl className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {hint && <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">{hint}</span>}
      </span>
      {kbd && <Kbd>{kbd}</Kbd>}
    </button>
  );
}

export function MenuDivider() {
  return <div className="my-1 border-t border-gray-100 dark:border-[#434c5e]" role="separator" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-3 pb-1 pt-2 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">{children}</p>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-sans text-[10px] text-gray-500 dark:border-[#4c566a] dark:bg-[#2e3440] dark:text-[#81a1c1]">
      {children}
    </kbd>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-md bg-gray-100 p-0.5 dark:bg-[#2e3440]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded px-2.5 py-1 text-xs transition-colors ${
            o.value === value
              ? "bg-white text-gray-900 shadow-sm dark:bg-[#434c5e] dark:text-[#eceff4]"
              : "text-gray-500 hover:text-gray-800 dark:text-[#81a1c1] dark:hover:text-[#eceff4]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-300 dark:bg-[#4c566a]"
      }`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`} />
    </button>
  );
}

/** Icon-only chrome button: muted at rest, accent on hover, always labelled. */
export function ChromeButton({
  label,
  onClick,
  active,
  children,
  className = "",
  ...rest
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
  className?: string;
  [key: `data-${string}`]: string | undefined;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm transition-colors ${
        active
          ? "bg-indigo-50 text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]"
          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-[#81a1c1] dark:hover:bg-[#434c5e] dark:hover:text-[#eceff4]"
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
