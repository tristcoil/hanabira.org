"use client";

/**
 * The confirmation for an Account action that cannot be taken back (ending a
 * vacation, spending a freeze, clearing history): the design-system modal
 * that says what will happen. The safe choice has focus; Escape and the
 * overlay keep things as they are.
 */

import { useEffect, useId, useRef, type ReactNode } from "react";
import { focusRing, secondaryBtn } from "../shared/ui";

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** The label while the action runs ("Ending…"). */
  busyLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const confirmBtn = `inline-flex items-center justify-center h-10 px-4 rounded-md text-sm font-medium bg-red-50 text-red-600 hover:bg-red-100 dark:bg-[#bf616a]/20 dark:text-[#bf616a] dark:hover:bg-[#bf616a]/30 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busyLabel,
  cancelLabel = "Keep it",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    keepRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) cancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div
        className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
        onClick={() => !busy && onCancel()}
        aria-hidden="true"
      />
      <div className="flex min-h-full items-end sm:items-center justify-center p-4">
        <div className="relative w-full sm:max-w-md bg-white dark:bg-[#3b4252] shadow-xl rounded-lg overflow-hidden dark:border dark:border-[#4c566a]">
          <div className="px-4 py-5 sm:px-6">
            <h2 id={titleId} className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              {title}
            </h2>
            <div className="mt-2 space-y-2 text-sm text-gray-700 dark:text-[#d8dee9]">{children}</div>
          </div>
          <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button ref={keepRef} type="button" onClick={onCancel} disabled={busy} className={secondaryBtn}>
              {cancelLabel}
            </button>
            <button type="button" onClick={onConfirm} disabled={busy} className={confirmBtn}>
              {busy ? busyLabel : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
