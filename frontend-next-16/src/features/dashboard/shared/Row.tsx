"use client";

/**
 * The dashboard's list row: icon tile, title, one-line subtitle, and either
 * a chevron (the whole row is the one link or button) or a trailing action
 * (then the row itself is not interactive). Never both: one control per row.
 * 60px tall; stack rows in a `divide-y divide-gray-200 dark:divide-[#4c566a]`
 * list.
 */

import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { iconTile } from "./ui";

type RowTarget =
  | { href: string; onClick?: never; action?: never }
  | { onClick: () => void; href?: never; action?: never }
  | { action?: ReactNode; href?: never; onClick?: never };

export type RowProps = RowTarget & {
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** Replaces the neutral icon tile (a flag, a glyph). */
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** lang attribute for CJK titles (e.g. "ja"), so they render with the right glyph shapes. */
  titleLang?: string;
  id?: string;
  className?: string;
};

const ROW = "flex w-full items-center gap-3 min-h-[60px] px-4 py-2.5 text-left";
// inset ring: rows sit edge to edge inside a card that clips overflow
const INTERACTIVE =
  "group transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]";

export default function Row(props: RowProps) {
  const { icon: Icon, leading, title, subtitle, titleLang, id, className = "" } = props;
  const body = (
    <>
      {leading ?? (Icon ? (
        <span className={iconTile} aria-hidden="true">
          <Icon className="h-5 w-5 text-gray-500 dark:text-[#81a1c1]" />
        </span>
      ) : null)}
      <span className="flex-1 min-w-0">
        <span lang={titleLang} className="block truncate text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          {title}
        </span>
        {subtitle ? <span className="block truncate text-xs text-gray-500 dark:text-[#81a1c1]">{subtitle}</span> : null}
      </span>
    </>
  );
  const chevron = (
    <ChevronRightIcon
      className="h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1] group-hover:text-indigo-500 dark:group-hover:text-[#88c0d0]"
      aria-hidden="true"
    />
  );

  if (props.href !== undefined) {
    return (
      <Link id={id} href={props.href} className={`${ROW} ${INTERACTIVE} ${className}`}>
        {body}
        {chevron}
      </Link>
    );
  }
  if (props.onClick !== undefined) {
    return (
      <button id={id} type="button" onClick={props.onClick} className={`${ROW} ${INTERACTIVE} ${className}`}>
        {body}
        {chevron}
      </button>
    );
  }
  return (
    <div id={id} className={`${ROW} ${className}`}>
      {body}
      {props.action ? <span className="shrink-0">{props.action}</span> : null}
    </div>
  );
}
