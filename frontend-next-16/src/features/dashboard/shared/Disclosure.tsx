"use client";

/**
 * A fold: closed by default, the learner's choice remembered per account,
 * and opened by a link to its hash (#usage-history opens the usage
 * history). Its body mounts only while open, so a fold costs nothing
 * until someone asks for it.
 *
 * openDisclosure(id) opens every mounted fold that owns `id` (its own id or
 * one of its `anchors`); a fold that mounts within 5 s of the call opens on
 * mount, which covers sections that render after their data arrives.
 * Custom markup (ledger rows) uses useDisclosure() for the same behaviour.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useRemembered } from "./useRemembered";
import { card, hashTarget } from "./ui";

const PENDING_MS = 5000;
const openers = new Map<string, Set<() => void>>();
const pending = new Map<string, number>();

/** Opens the fold(s) owning `id`. Returns false when none is mounted yet (one mounting within 5 s opens). */
export function openDisclosure(id: string): boolean {
  const owners = openers.get(id);
  if (owners && owners.size) {
    owners.forEach((open) => open());
    pending.delete(id);
    return true;
  }
  pending.set(id, Date.now() + PENDING_MS);
  return false;
}

/** Withdraws a pending open (the learner moved on before the fold appeared). */
export function cancelOpenDisclosure(id: string): void {
  pending.delete(id);
}

function takePending(ids: readonly string[]): boolean {
  const now = Date.now();
  let hit = false;
  for (const id of ids) {
    const until = pending.get(id);
    if (until === undefined) continue;
    pending.delete(id);
    if (until > now) hit = true;
  }
  return hit;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseDisclosureOptions {
  /**
   * Stable id: the remembered-state key and an openDisclosure() target. With
   * custom markup, also put it on the root element (`id={id}` plus
   * ui.hashTarget) so `#id` links scroll to it.
   */
  id: string;
  /** Other hash targets inside the body that open this fold too. */
  anchors?: readonly string[];
  defaultOpen?: boolean;
  /** Remember the learner's choice per account (default true). Opening through a link is never remembered. */
  remember?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export interface DisclosureState {
  open: boolean;
  /** The body has been shown at least once (for bodies kept mounted afterwards). */
  opened: boolean;
  toggle: () => void;
  setOpen: (open: boolean) => void;
  /** Spread on the header <button>. */
  buttonProps: { type: "button"; id: string; "aria-expanded": boolean; "aria-controls": string; onClick: () => void };
  /** The body's id (aria-controls target). */
  panelId: string;
}

export function useDisclosure({ id, anchors, defaultOpen = false, remember = true, onOpenChange }: UseDisclosureOptions): DisclosureState {
  const [remembered, setRemembered] = useRemembered(id, defaultOpen);
  const [local, setLocal] = useState(defaultOpen);
  const [linked, setLinked] = useState(false);
  const chosen = remember ? remembered : local;
  const open = linked || chosen;
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);

  const anchorKey = (anchors ?? []).join("\n");

  // A link that arrived before this fold mounted: open before the first paint.
  useIsomorphicLayoutEffect(() => {
    if (takePending([id, ...(anchorKey ? anchorKey.split("\n") : [])])) setLinked(true);
  }, [id, anchorKey]);

  useEffect(() => {
    const ids = [id, ...(anchorKey ? anchorKey.split("\n") : [])];
    const openFromLink = () => setLinked(true);
    for (const key of ids) {
      if (!openers.has(key)) openers.set(key, new Set());
      openers.get(key)!.add(openFromLink);
    }
    return () => {
      for (const key of ids) {
        const owners = openers.get(key);
        owners?.delete(openFromLink);
        if (owners && owners.size === 0) openers.delete(key);
      }
    };
  }, [id, anchorKey]);

  const setOpen = useCallback(
    (next: boolean) => {
      setLinked(false);
      if (remember) setRemembered(next);
      else setLocal(next);
      onOpenChange?.(next);
    },
    [remember, setRemembered, onOpenChange],
  );
  const toggle = useCallback(() => setOpen(!open), [setOpen, open]);

  const reactId = useId();
  const panelId = `${id}-panel-${reactId}`;
  return {
    open,
    opened,
    toggle,
    setOpen,
    buttonProps: { type: "button", id: `${id}-button-${reactId}`, "aria-expanded": open, "aria-controls": panelId, onClick: toggle },
    panelId,
  };
}

export interface DisclosureProps extends UseDisclosureOptions {
  title: ReactNode;
  /** Muted text after the title: "5 of 13 answered", "news, a fact, shortcuts". */
  summary?: ReactNode;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** h2 for a section (default), h3 for a fold inside one. */
  level?: 2 | 3;
  /** "card": a standalone card (default). "plain": header and body only, for folds inside a card. */
  variant?: "card" | "plain";
  /** A row in an index of folds: smaller, regular-weight title so the list recedes. */
  dense?: boolean;
  /** Keep the body mounted after the first open (a form keeps what was typed). */
  keepMounted?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export default function Disclosure({
  title,
  summary,
  icon: Icon,
  level = 2,
  variant = "card",
  dense = false,
  keepMounted = false,
  className = "",
  bodyClassName = "px-4 pb-4 sm:px-6",
  children,
  ...options
}: DisclosureProps) {
  const { open, opened, buttonProps, panelId } = useDisclosure(options);
  const Heading = level === 3 ? "h3" : "h2";
  const showBody = open || (keepMounted && opened);

  return (
    <section id={options.id} className={`${hashTarget} ${variant === "card" ? card : ""} ${className}`}>
      <Heading>
        <button
          {...buttonProps}
          className={`w-full ${dense ? "min-h-11 py-2" : "min-h-14 py-3"} px-4 sm:px-6 flex items-center gap-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]`}
        >
          {Icon && <Icon className="h-5 w-5 shrink-0 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />}
          <span
            className={`flex-1 min-w-0 ${dense ? "text-sm text-gray-700 dark:text-[#d8dee9]" : "text-base font-medium text-gray-900 dark:text-[#eceff4]"}`}
          >
            {title}
            {summary ? <span className="font-normal text-sm text-gray-500 dark:text-[#81a1c1]"> · {summary}</span> : null}
          </span>
          <ChevronDownIcon
            className={`h-5 w-5 shrink-0 text-gray-400 dark:text-[#81a1c1] transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </Heading>
      {showBody && (
        <div id={panelId} role="region" aria-labelledby={buttonProps.id} hidden={!open} className={bodyClassName}>
          {children}
        </div>
      )}
    </section>
  );
}
