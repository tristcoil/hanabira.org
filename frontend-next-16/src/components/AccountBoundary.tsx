"use client";

import { Fragment, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useUser } from "@/lib/localUser";
import type { Owner } from "@/lib/path-progress";

/** Changing identity discards unfinished exercises and their captured callbacks. */
export default function AccountBoundary({ children, quiet = false }: {
  children: (owner: Owner) => ReactNode;
  quiet?: boolean;
}) {
  const pathname = usePathname();
  const { user } = useUser();
  const owner = user?.sub ?? null;
  return <Fragment key={`${pathname}:${owner === null ? "guest" : `account:${owner}`}`}>{children(owner)}</Fragment>;
}
