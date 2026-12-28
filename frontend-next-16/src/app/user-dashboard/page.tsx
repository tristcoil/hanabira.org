"use client";

import { Suspense } from "react";
import DashboardShell from "@/features/dashboard/shell/DashboardShell";
import DashboardSkeleton from "@/features/dashboard/shell/DashboardSkeleton";

// The tab lives in the URL (useSearchParams), which needs a Suspense boundary.
export default function UserDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardShell />
    </Suspense>
  );
}
