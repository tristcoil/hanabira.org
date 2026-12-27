'use client';

/**
 * "What you used AI for" in the dashboard's Usage history fold: features by
 * name (never endpoint paths), ranked, each share taken over the chosen
 * period's own uses. A labelled list with thin bars in one colour: the list is
 * its own table, and the bar only shows the share at a glance.
 */

import { useQuietCached } from '@/features/dashboard/plan/quietCache';
import { parseBreakdown, summarizeBreakdown } from '@/features/dashboard/plan/usageBreakdown';
import { textLink } from '@/features/dashboard/shared/ui';

interface EndpointBreakdownProps {
  days: number;
}

const EndpointBreakdownChart = ({ days }: EndpointBreakdownProps) => {
  const { data, error, loading, reload } = useQuietCached(`/llm-api/v1/user-usage-breakdown?days=${days}`, {
    parse: parseBreakdown,
  });

  if (!data && loading) {
    return (
      <ul className="space-y-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="space-y-1.5">
            <div className="h-3 w-40 rounded bg-gray-100 dark:bg-[#434c5e]" />
            <div className="h-1.5 rounded-full bg-gray-100 dark:bg-[#434c5e]" />
          </li>
        ))}
      </ul>
    );
  }
  if (!data) {
    return (
      <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
        {error ? "Couldn't load what you used AI for" : 'Nothing to show yet'}
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => void reload()} className={textLink}>
          Retry
        </button>
      </p>
    );
  }

  const { rows, total } = summarizeBreakdown(data);
  if (total === 0) {
    return <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">No AI use in the last {days} days.</p>;
  }

  return (
    <div>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-gray-700 dark:text-[#d8dee9]">{row.label}</span>
              <span className="shrink-0 tabular-nums text-gray-900 dark:text-[#eceff4]">
                {row.count.toLocaleString('en-US')}
                <span className="ml-2 text-xs text-gray-500 dark:text-[#81a1c1]">{row.percent}%</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-[#2e3440]" aria-hidden="true">
              <div
                className="h-full rounded-full bg-indigo-500 dark:bg-[#88c0d0]"
                style={{ width: `${Math.max(2, Math.round(row.share * 100))}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">
        {total.toLocaleString('en-US')} {total === 1 ? 'use' : 'uses'} in the last {days} days
      </p>
    </div>
  );
};

export default EndpointBreakdownChart;
