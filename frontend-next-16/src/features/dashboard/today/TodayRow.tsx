"use client";

/**
 * A secondary row of the Today card: neutral icon tile, one line of title,
 * one of subtitle, the whole row one link (shared Row, 60px). "All caught
 * up" is information, not a door, so it renders without a link.
 */

import type { ComponentType, SVGProps } from "react";
import {
  BoltIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  MapIcon,
  PlayCircleIcon,
  RectangleStackIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import type { TodayItem, TodayItemKind } from "@/features/today/orderToday";
import Row from "../shared/Row";

export const TODAY_ICONS: Record<TodayItemKind, ComponentType<SVGProps<SVGSVGElement>>> = {
  reviews: BoltIcon,
  catchUp: BoltIcon,
  reviewsError: ExclamationTriangleIcon,
  caughtUp: CheckCircleIcon,
  path: MapIcon,
  newCards: RectangleStackIcon,
  resume: PlayCircleIcon,
  payoff: SparklesIcon,
};

/** The item's title, with a named title (unit, video) tagged in its own language. */
export function ItemTitle({ item }: { item: TodayItem }) {
  if (!item.name) return <>{item.title}</>;
  return (
    <>
      {item.title}{" "}
      {<span lang={item.name.lang}>{item.name.text}</span>}
    </>
  );
}

export default function TodayRow({ item }: { item: TodayItem }) {
  const common = {
    icon: TODAY_ICONS[item.kind],
    title: <ItemTitle item={item} />,
    subtitle: item.subtitle,
    className: "sm:px-6",
  };
  if (item.kind === "caughtUp") return <Row {...common} />;
  return <Row {...common} href={item.href} />;
}
