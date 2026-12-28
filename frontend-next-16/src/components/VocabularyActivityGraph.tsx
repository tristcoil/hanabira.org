"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  ChartOptions,
} from "chart.js";
import { Line, Bar } from "react-chartjs-2";
import { makeAuthenticatedRequest } from "@/utils/api";
import { 
  ChartBarIcon, 
  ExclamationCircleIcon, 
  InformationCircleIcon,
  ArrowPathIcon,
  TrashIcon
} from '@heroicons/react/24/outline';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface VocabularyActivityGraphProps {
  className?: string;
  /**
   * Session token used for authenticated backend calls.
   * Historically this was an idToken; now it's whatever /api/token returns
   * as the usable JWT (accessToken or idToken).
   */
  authToken: string;
  /** When true, skips rendering the outer card wrapper and header (for embedding inside a parent container). */
  embedded?: boolean;
}

type ViewMode = "dailyFlips" | "dailyKnown" | "levelBreakdown" | "cumulative";
type TimeRange = "7days" | "30days" | "90days" | "all";

interface ActivityData {
  date: string;
  totalFlips: number;
  newKnownWords: number;
  levelBreakdown: {
    JLPT_N5: number;
    JLPT_N4: number;
    JLPT_N3: number;
    JLPT_N2: number;
    JLPT_N1: number;
  };
}

interface ActivityResponse {
  success: boolean;
  data: ActivityData[];
  summary: {
    totalFlips: number;
    totalKnownWords: number;
    avgFlipsPerDay: number;
    avgWordsPerDay: number;
  };
}

export default function VocabularyActivityGraph({ className = "", authToken, embedded = false }: VocabularyActivityGraphProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("dailyFlips");
  const [timeRange, setTimeRange] = useState<TimeRange>("30days");
  const [activityData, setActivityData] = useState<ActivityData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState({
    totalFlips: 0,
    totalKnownWords: 0,
    avgFlipsPerDay: 0,
    avgWordsPerDay: 0
  });
  const chartRef = useRef(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Get data based on time range
  const getDaysFromTimeRange = (range: TimeRange): number => {
    switch (range) {
      case "7days": return 7;
      case "30days": return 30;
      case "90days": return 90;
      case "all": return 365;
      default: return 30;
    }
  };

  // Fetch real data from backend
  const fetchActivityData = useCallback(async () => {
    if (!authToken) return;

    setIsLoading(true);
    setError(null);

    try {
      const days = getDaysFromTimeRange(timeRange);
      const response = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/vocabulary-activity/stats?days=${days}`,
        authToken
      ) as ActivityResponse;

      if (response.success) {
        setActivityData(response.data);
        setSummary(response.summary);
      } else {
        setError('Failed to load activity data');
      }
    } catch (err) {
      console.error('Error fetching activity data:', err);
      setError('Error loading activity data');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [authToken, timeRange]);

  // Reset all activity data (dev only)
  const handleResetActivity = useCallback(async () => {
    if (!authToken) return;
    
    const confirmed = window.confirm(
      "⚠️ DEV MODE: This will permanently delete all your vocabulary activity data. Are you sure?"
    );
    
    if (!confirmed) return;

    setIsResetting(true);

    try {
      const response = await makeAuthenticatedRequest(
        "DELETE",
        "/f-api/v1/vocabulary-activity/reset",
        authToken
      ) as { success: boolean; message: string; deletedCount: number };

      if (response.success) {
        console.log(`Reset successful: ${response.message}`);
        // Clear local data and refresh
        setActivityData([]);
        setSummary({
          totalFlips: 0,
          totalKnownWords: 0,
          avgFlipsPerDay: 0,
          avgWordsPerDay: 0
        });
        await fetchActivityData();
      }
    } catch (err) {
      console.error('Error resetting activity data:', err);
      alert('Failed to reset activity data. Check console for details.');
    } finally {
      setIsResetting(false);
    }
  }, [authToken, fetchActivityData]);

  useEffect(() => {
    fetchActivityData();
  }, [fetchActivityData]);

  // Process activity data for charts
  const processedData = {
    dates: activityData.map(d => {
      const date = new Date(d.date);
      return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }),
    flips: activityData.map(d => d.totalFlips),
    knownWords: activityData.map(d => d.newKnownWords),
    n5Words: activityData.map(d => d.levelBreakdown?.JLPT_N5 || 0),
    n4Words: activityData.map(d => d.levelBreakdown?.JLPT_N4 || 0),
    n3Words: activityData.map(d => d.levelBreakdown?.JLPT_N3 || 0),
    n2Words: activityData.map(d => d.levelBreakdown?.JLPT_N2 || 0),
    n1Words: activityData.map(d => d.levelBreakdown?.JLPT_N1 || 0),
  };

  // Calculate cumulative data
  const getCumulativeData = () => {
    let cumFlips = 0;
    let cumKnown = 0;
    const cumulativeFlips: number[] = [];
    const cumulativeKnown: number[] = [];

    processedData.flips.forEach((flips, index) => {
      cumFlips += flips;
      cumKnown += processedData.knownWords[index];
      cumulativeFlips.push(cumFlips);
      cumulativeKnown.push(cumKnown);
    });

    return { cumulativeFlips, cumulativeKnown };
  };

  const cumulativeData = getCumulativeData();

  // Chart data configurations
  const getDailyFlipsData = () => ({
    labels: processedData.dates,
    datasets: [
      {
        label: "Card Flips",
        data: processedData.flips,
        borderColor: "rgb(99, 102, 241)",
        backgroundColor: "rgba(99, 102, 241, 0.1)",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 3,
        pointHoverRadius: 5,
      },
    ],
  });

  const getDailyKnownData = () => ({
    labels: processedData.dates,
    datasets: [
      {
        label: "New Known Words",
        data: processedData.knownWords,
        borderColor: "rgb(34, 197, 94)",
        backgroundColor: "rgba(34, 197, 94, 0.1)",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 3,
        pointHoverRadius: 5,
      },
    ],
  });

  const getLevelBreakdownData = () => ({
    labels: processedData.dates,
    datasets: [
      {
        label: "N5",
        data: processedData.n5Words,
        backgroundColor: "rgba(239, 68, 68, 0.8)",
        borderColor: "rgb(239, 68, 68)",
        borderWidth: 1,
      },
      {
        label: "N4",
        data: processedData.n4Words,
        backgroundColor: "rgba(249, 115, 22, 0.8)",
        borderColor: "rgb(249, 115, 22)",
        borderWidth: 1,
      },
      {
        label: "N3",
        data: processedData.n3Words,
        backgroundColor: "rgba(234, 179, 8, 0.8)",
        borderColor: "rgb(234, 179, 8)",
        borderWidth: 1,
      },
      {
        label: "N2",
        data: processedData.n2Words,
        backgroundColor: "rgba(34, 197, 94, 0.8)",
        borderColor: "rgb(34, 197, 94)",
        borderWidth: 1,
      },
      {
        label: "N1",
        data: processedData.n1Words,
        backgroundColor: "rgba(99, 102, 241, 0.8)",
        borderColor: "rgb(99, 102, 241)",
        borderWidth: 1,
      },
    ],
  });

  const getCumulativeChartData = () => ({
    labels: processedData.dates,
    datasets: [
      {
        label: "Cumulative Flips",
        data: cumulativeData.cumulativeFlips,
        borderColor: "rgb(99, 102, 241)",
        backgroundColor: "rgba(99, 102, 241, 0.1)",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        yAxisID: "y",
      },
      {
        label: "Cumulative Known Words",
        data: cumulativeData.cumulativeKnown,
        borderColor: "rgb(34, 197, 94)",
        backgroundColor: "rgba(34, 197, 94, 0.1)",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        yAxisID: "y1",
      },
    ],
  });

  // Chart options
  const getLineChartOptions = (): ChartOptions<"line"> => {
    const isDark = document.documentElement.classList.contains("dark");
    const textColor = isDark ? "#d8dee9" : "#374151";
    const gridColor = isDark ? "rgba(76, 86, 106, 0.3)" : "rgba(229, 231, 235, 0.8)";

    const baseOptions: ChartOptions<"line"> = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top" as const,
          labels: {
            color: textColor,
            font: { size: 12 },
            padding: 15,
            usePointStyle: true,
          },
        },
        tooltip: {
          backgroundColor: isDark ? "rgba(59, 66, 82, 0.95)" : "rgba(255, 255, 255, 0.95)",
          titleColor: textColor,
          bodyColor: textColor,
          borderColor: isDark ? "#4c566a" : "#e5e7eb",
          borderWidth: 1,
          padding: 12,
          displayColors: true,
          callbacks: {
            label: function (context) {
              let label = context.dataset.label || "";
              if (label) {
                label += ": ";
              }
              label += context.parsed.y.toLocaleString();
              return label;
            },
          },
        },
      },
      scales: {
        x: {
          grid: {
            display: false,
          },
          ticks: {
            color: textColor,
            maxRotation: 45,
            minRotation: 45,
            font: { size: 10 },
          },
        },
        y: {
          beginAtZero: true,
          grid: {
            color: gridColor,
          },
          ticks: {
            color: textColor,
            font: { size: 11 },
          },
        },
      },
    };

    // Special config for cumulative view with dual Y-axes
    if (viewMode === "cumulative") {
      return {
        ...baseOptions,
        scales: {
          ...baseOptions.scales,
          y: {
            type: "linear",
            display: true,
            position: "left",
            beginAtZero: true,
            grid: {
              color: gridColor,
            },
            ticks: {
              color: textColor,
              font: { size: 11 },
            },
            title: {
              display: true,
              text: "Card Flips",
              color: textColor,
            },
          },
          y1: {
            type: "linear",
            display: true,
            position: "right",
            beginAtZero: true,
            grid: {
              drawOnChartArea: false,
            },
            ticks: {
              color: textColor,
              font: { size: 11 },
            },
            title: {
              display: true,
              text: "Known Words",
              color: textColor,
            },
          },
        },
      } as ChartOptions<"line">;
    }

    return baseOptions;
  };

  const getBarChartOptions = (): ChartOptions<"bar"> => {
    const isDark = document.documentElement.classList.contains("dark");
    const textColor = isDark ? "#d8dee9" : "#374151";
    const gridColor = isDark ? "rgba(76, 86, 106, 0.3)" : "rgba(229, 231, 235, 0.8)";

    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top" as const,
          labels: {
            color: textColor,
            font: { size: 12 },
            padding: 15,
            usePointStyle: true,
          },
        },
        tooltip: {
          backgroundColor: isDark ? "rgba(59, 66, 82, 0.95)" : "rgba(255, 255, 255, 0.95)",
          titleColor: textColor,
          bodyColor: textColor,
          borderColor: isDark ? "#4c566a" : "#e5e7eb",
          borderWidth: 1,
          padding: 12,
          displayColors: true,
          callbacks: {
            label: function (context) {
              let label = context.dataset.label || "";
              if (label) {
                label += ": ";
              }
              label += context.parsed.y.toLocaleString();
              return label;
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: {
            display: false,
          },
          ticks: {
            color: textColor,
            maxRotation: 45,
            minRotation: 45,
            font: { size: 10 },
          },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: {
            color: gridColor,
          },
          ticks: {
            color: textColor,
            font: { size: 11 },
          },
        },
      },
    };
  };

  // Get chart data based on view mode
  const getChartData = () => {
    switch (viewMode) {
      case "dailyFlips": return getDailyFlipsData();
      case "dailyKnown": return getDailyKnownData();
      case "levelBreakdown": return getLevelBreakdownData();
      case "cumulative": return getCumulativeChartData();
      default: return getDailyFlipsData();
    }
  };

  // Summary statistics from backend
  const getTotalFlips = () => summary.totalFlips;
  const getTotalKnown = () => summary.totalKnownWords;
  const getAverageFlips = () => Math.round(summary.avgFlipsPerDay);
  const getAverageKnown = () => Math.round(summary.avgWordsPerDay);

  return (
    <div className={embedded ? className : `bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] ${className}`}>
      {/* Header - hidden when embedded in a parent container */}
      {!embedded && (
        <div className="p-4 border-b border-gray-200 dark:border-[#4c566a]">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center space-x-3">
              <ChartBarIcon className="w-6 h-6 text-indigo-600 dark:text-[#5e81ac]" />
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4]">Vocabulary Activity</h3>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  Vocabulary flips & known words over time
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className={`${embedded ? '' : 'p-4 border-b border-gray-200 dark:border-[#4c566a]'}`}>
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            {/* View Mode Selector */}
            <select
              aria-label="Select view mode"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as ViewMode)}
              className="px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-transparent"
            >
              <option value="dailyFlips">Daily Card Flips</option>
              <option value="dailyKnown">New Known Words</option>
              <option value="levelBreakdown">JLPT Level Breakdown</option>
              <option value="cumulative">Cumulative Progress</option>
            </select>

            {/* Time Range Selector */}
            <select
              aria-label="Select time range"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as TimeRange)}
              className="px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-transparent"
            >
              <option value="7days">Last 7 Days</option>
              <option value="30days">Last 30 Days</option>
              <option value="90days">Last 90 Days</option>
              <option value="all">All Time</option>
            </select>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => {
                setIsRefreshing(true);
                fetchActivityData();
              }}
              disabled={isLoading || isRefreshing || !authToken}
              className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e] disabled:opacity-60 disabled:cursor-not-allowed"
           >
              <ArrowPathIcon className={`w-4 h-4 mr-1 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "Refreshing" : "Refresh"}
            </button>

            {/* Reset Button (Dev Mode) */}
            <button
              type="button"
              onClick={handleResetActivity}
              disabled={isLoading || isResetting || !authToken}
              className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-medium rounded-md border border-red-300 dark:border-[#bf616a] bg-white dark:bg-[#2e3440] text-red-600 dark:text-[#bf616a] hover:bg-red-50 dark:hover:bg-[#bf616a]/10 disabled:opacity-60 disabled:cursor-not-allowed"
              title="Reset all vocabulary activity data (Dev mode)"
            >
              <TrashIcon className={`w-4 h-4 mr-1 ${isResetting ? "animate-spin" : ""}`} />
              {isResetting ? "Resetting..." : "Reset Data"}
            </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="p-4 border-b border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="text-center">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Total Flips</p>
            <p className="text-xl font-bold text-indigo-600 dark:text-[#5e81ac]">{getTotalFlips().toLocaleString()}</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Avg Flips/Day</p>
            <p className="text-xl font-bold text-blue-600 dark:text-[#88c0d0]">{getAverageFlips()}</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">New Known Words</p>
            <p className="text-xl font-bold text-green-600 dark:text-[#a3be8c]">{getTotalKnown()}</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-1">Avg Words/Day</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-[#8fbcbb]">{getAverageKnown()}</p>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="p-6">
        <div className="h-80">
          {viewMode === "levelBreakdown" ? (
            <Bar ref={chartRef} data={getChartData()} options={getBarChartOptions()} />
          ) : (
            <Line ref={chartRef} data={getChartData()} options={getLineChartOptions()} />
          )}
        </div>
      </div>

      {/* Loading/Error States */}
      {isLoading && (
        <div className="p-4 border-t border-gray-200 dark:border-[#4c566a]">
          <div className="flex items-center justify-center space-x-2 text-gray-600 dark:text-[#81a1c1]">
            <div className="animate-spin h-5 w-5 border-2 border-indigo-600 dark:border-[#88c0d0] border-t-transparent rounded-full"></div>
            <span>Loading activity data...</span>
          </div>
        </div>
      )}
      
      {error && (
        <div className="p-4 border-t border-gray-200 dark:border-[#4c566a] bg-red-50 dark:bg-[#bf616a]/10">
          <div className="flex items-start space-x-2">
            <ExclamationCircleIcon className="w-5 h-5 text-red-600 dark:text-[#bf616a] flex-shrink-0 mt-0.5" />
            <div className="text-sm text-red-900 dark:text-[#d8dee9]">
              <p className="font-medium mb-1">Error Loading Data</p>
              <p className="text-xs text-red-700 dark:text-[#81a1c1]">
                {error} - Start using the quick_vocab page to generate activity data.
              </p>
            </div>
          </div>
        </div>
      )}
      
      {!isLoading && !error && activityData.length === 0 && (
        <div className="p-4 border-t border-gray-200 dark:border-[#4c566a] bg-blue-50 dark:bg-[#5e81ac]/10">
          <div className="flex items-start space-x-2">
            <InformationCircleIcon className="w-5 h-5 text-blue-600 dark:text-[#88c0d0] flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-900 dark:text-[#d8dee9]">
              <p className="font-medium mb-1">No Activity Data Yet</p>
              <p className="text-xs text-blue-700 dark:text-[#81a1c1]">
                Start practicing vocabulary on the quick_vocab page to see your progress here!
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
