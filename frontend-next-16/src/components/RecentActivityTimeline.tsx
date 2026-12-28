"use client";

import { useState, useEffect, useCallback } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import {
  BoltIcon,
  BookOpenIcon,
  CheckCircleIcon,
  SparklesIcon,
  DocumentTextIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";

interface Activity {
  type: string;
  icon: string;
  title: string;
  description: string;
  timestamp: string;
}

interface RecentActivityTimelineProps {
  idToken: string;
}

const iconMap: Record<string, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  BoltIcon,
  BookOpenIcon,
  CheckCircleIcon,
  SparklesIcon,
  DocumentTextIcon,
  ClockIcon,
};

function timeAgo(timestamp: string): string {
  if (!timestamp) return "";
  try {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return "just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return timestamp.slice(0, 10);
  }
}

function getIconColor(type: string): string {
  switch (type) {
    case "login": return "text-blue-500 dark:text-[#88c0d0]";
    case "vocab_known": return "text-emerald-500 dark:text-[#a3be8c]";
    case "card_flip": return "text-indigo-500 dark:text-[#5e81ac]";
    case "mined_word": return "text-amber-500 dark:text-[#ebcb8b]";
    case "subtitle_download": return "text-red-500 dark:text-[#bf616a]";
    default: return "text-gray-500 dark:text-[#81a1c1]";
  }
}

export default function RecentActivityTimeline({ idToken }: RecentActivityTimelineProps) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchActivities = useCallback(async () => {
    if (!idToken) return;
    setLoading(true);
    try {
      const data = await makeAuthenticatedRequest("GET", "/f-api/v1/recent-activity?limit=15", idToken);
      if (data?.activities) {
        setActivities(data.activities);
      }
    } catch (error) {
      console.error("Error fetching recent activity:", error);
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
        <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">
          Recent Activity
        </h2>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 animate-pulse">
              <div className="w-8 h-8 bg-gray-200 dark:bg-[#4c566a] rounded-full" />
              <div className="flex-1">
                <div className="h-3 bg-gray-200 dark:bg-[#4c566a] rounded w-2/3 mb-1" />
                <div className="h-2.5 bg-gray-100 dark:bg-[#434c5e] rounded w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
        <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">
          Recent Activity
        </h2>
        <p className="text-sm text-gray-400 dark:text-[#81a1c1] text-center py-4">
          No activity yet. Start studying to see your timeline!
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-4">
      <h2 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">
        Recent Activity
      </h2>
      <div className="space-y-1">
        {activities.map((activity, idx) => {
          const IconComponent = iconMap[activity.icon] || ClockIcon;
          const colorClass = getIconColor(activity.type);
          return (
            <div
              key={idx}
              className="flex items-start gap-3 py-2 border-b border-gray-100 dark:border-[#4c566a]/50 last:border-0"
            >
              <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center bg-gray-50 dark:bg-[#2e3440] mt-0.5`}>
                <IconComponent className={`w-4 h-4 ${colorClass}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-900 dark:text-[#eceff4] truncate">
                  {activity.title}
                </p>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">
                  {activity.description}
                </p>
              </div>
              <span className="text-[10px] text-gray-400 dark:text-[#4c566a] whitespace-nowrap flex-shrink-0 mt-0.5">
                {timeAgo(activity.timestamp)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
