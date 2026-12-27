'use client';

/**
 * "AI uses per day" for the dashboard's Usage history fold: one column per
 * UTC day, every request counted (answers we had saved too, which are free).
 * One series, so no legend; a table twin for anyone who would rather read the
 * numbers. The period is chosen by the fold, above both of its charts.
 */

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { useQuietCached } from '@/features/dashboard/plan/quietCache';
import { dailyUses, parseHistory } from '@/features/dashboard/plan/usageBreakdown';
import { textLinkXs } from '@/features/dashboard/plan/planUi';
import { textLink } from '@/features/dashboard/shared/ui';

interface UsageHistoryProps {
  days: number;
}

// Chart colours as CSS variables, so dark mode switches them with the page.
const VIZ =
  '[--viz-bar:#6366f1] dark:[--viz-bar:#88c0d0] [--viz-grid:#e5e7eb] dark:[--viz-grid:#434c5e] [--viz-axis:#6b7280] dark:[--viz-axis:#81a1c1] [--viz-cursor:#f3f4f6] dark:[--viz-cursor:#434c5e]';

const label = (date: string, long = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(long ? { weekday: 'short' as const } : {}),
    timeZone: 'UTC',
  });

const uses = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'use' : 'uses'}`;

function DayTooltip({ active, payload }: TooltipProps<number, string>) {
  const point = active && payload?.length ? (payload[0].payload as { date: string; uses: number }) : null;
  if (!point) return null;
  return (
    <div className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]">
      <p className="text-gray-500 dark:text-[#81a1c1]">{label(point.date, true)}</p>
      <p className="font-medium text-gray-900 dark:text-[#eceff4]">{uses(point.uses)}</p>
    </div>
  );
}

const UsageHistoryChart = ({ days }: UsageHistoryProps) => {
  const { data, error, loading, reload } = useQuietCached(`/llm-api/v1/user-usage-history?days=${days}`, { parse: parseHistory });
  const [asTable, setAsTable] = useState(false);

  if (!data && loading) {
    return <div className="h-[200px] rounded-md bg-gray-50 dark:bg-[#2e3440]" aria-hidden="true" />;
  }
  if (!data) {
    return (
      <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
        {error ? "Couldn't load your usage history" : 'No usage history yet'}
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => void reload()} className={textLink}>
          Retry
        </button>
      </p>
    );
  }

  const series = dailyUses(data, days);
  const total = series.reduce((sum, d) => sum + d.uses, 0);
  if (total === 0) {
    return <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">No AI use in the last {days} days.</p>;
  }

  return (
    <div className={VIZ}>
      {asTable ? (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">AI uses per day, last {days} days</caption>
          <thead>
            <tr className="text-xs text-gray-500 dark:text-[#81a1c1]">
              <th scope="col" className="py-1 font-medium">Day</th>
              <th scope="col" className="py-1 text-right font-medium">Uses</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {series
              .filter((d) => d.uses > 0)
              .reverse()
              .map((d) => (
                <tr key={d.date}>
                  <td className="py-1.5 text-gray-700 dark:text-[#d8dee9]">{label(d.date, true)}</td>
                  <td className="py-1.5 text-right tabular-nums text-gray-900 dark:text-[#eceff4]">{d.uses.toLocaleString('en-US')}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <div role="img" aria-label={`AI uses per day over the last ${days} days: ${uses(total)} in all`}>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={series} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
              <XAxis
                dataKey="date"
                tickFormatter={(d: string) => label(d)}
                tick={{ fontSize: 12, fill: 'var(--viz-axis)' }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                width={32}
                tick={{ fontSize: 12, fill: 'var(--viz-axis)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ fill: 'var(--viz-cursor)' }} content={<DayTooltip />} />
              <Bar dataKey="uses" fill="var(--viz-bar)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <button
        type="button"
        aria-pressed={asTable}
        onClick={() => setAsTable((v) => !v)}
        className={`${textLinkXs} mt-2`}
      >
        {asTable ? 'Show as chart' : 'Show as table'}
      </button>
    </div>
  );
};

export default UsageHistoryChart;
