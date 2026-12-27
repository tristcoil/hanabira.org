"use client";

/**
 * Usage: the last 30 days of usage history (#usage-history). The self-hosted
 * build has no plans and no quotas, so there are no allowances to show.
 */

import { ChartBarIcon } from "@heroicons/react/24/outline";
import EndpointBreakdownChart from "@/components/EndpointBreakdownChart";
import UsageHistoryChart from "@/components/UsageHistoryChart";
import SectionBoundary from "../shell/SectionBoundary";
import type { PanelProps } from "../shell/types";
import Disclosure from "../shared/Disclosure";
import { cardBody } from "../shared/ui";

export default function PlanTab({ anchor }: PanelProps) {
  void anchor; // the shell's useHashTarget reveals #usage and #usage-history
  return (
    <div className="space-y-4 sm:space-y-6">
      <Disclosure id="usage-history" title="Usage history" summary="30 days" icon={ChartBarIcon} bodyClassName={`${cardBody} space-y-6`}>
        <SectionBoundary name="usage history">
          <UsageHistoryChart days={30} />
          <EndpointBreakdownChart days={7} />
        </SectionBoundary>
      </Disclosure>
    </div>
  );
}
