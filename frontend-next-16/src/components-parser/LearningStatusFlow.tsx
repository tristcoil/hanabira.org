"use client";

import { useEffect, useRef, useState } from "react";
import { 
  CheckCircleIcon, 
  EyeIcon, 
  QuestionMarkCircleIcon,
  InformationCircleIcon 
} from "@heroicons/react/24/outline";

interface LearningStatusFlowProps {
  /**
   * Learning status data (left side of the flow)
   */
  statusData: {
    unknown: number;
    seen: number;
    known: number;
  };
  
  /**
   * JLPT level distribution data (right side of the flow)
   */
  jlptData: {
    n5: number;
    n4: number;
    n3: number;
    n2: number;
    n1: number;
    others: number;
  };
  
  /**
   * Flow connections showing how status maps to JLPT levels
   * If not provided, will use dummy distribution based on typical patterns
   */
  flows?: Array<{
    from: 'Unknown' | 'Seen' | 'Known';
    to: 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | 'Others';
    value: number;
  }>;
}

export default function LearningStatusFlow({
  statusData,
  jlptData,
  flows
}: LearningStatusFlowProps) {
  const chartRef = useRef<HTMLCanvasElement>(null);
  const [chartInstance, setChartInstance] = useState<any>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    const loadChartJS = async () => {
      try {
        const { Chart, registerables } = await import('chart.js');
        const { SankeyController, Flow } = await import('chartjs-chart-sankey');

        Chart.register(...registerables, SankeyController, Flow);

        const ctx = chartRef.current?.getContext('2d');
        if (!ctx) return;

        // Destroy existing chart if any
        if (chartInstance) {
          chartInstance.destroy();
        }

        // Use provided flows or generate default distribution
        const flowData = flows || generateDefaultFlows(statusData, jlptData);

        // Convert to Chart.js Sankey format
        const chartFlows = flowData.map(f => ({
          from: f.from,
          to: f.to,
          flow: f.value
        }));

        // Color mapping
        const statusColors: Record<string, string> = {
          'Unknown': '#bf616a',  // Red
          'Seen': '#ebcb8b',      // Yellow
          'Known': '#a3be8c'      // Green
        };

        const jlptColors: Record<string, string> = {
          'N5': '#88c0d0',        // Light blue
          'N4': '#a3be8c',        // Green
          'N3': '#ebcb8b',        // Yellow
          'N2': '#d08770',        // Orange
          'N1': '#bf616a',        // Red
          'Others': '#b48ead'     // Purple
        };

        const newChart = new Chart(ctx, {
          type: 'sankey' as any,
          data: {
            datasets: [{
              label: 'Learning Status Flow',
              data: chartFlows,
              colorFrom: (c: any) => statusColors[c.raw.from] || '#999',
              colorTo: (c: any) => jlptColors[c.raw.to] || '#999',
              colorMode: 'gradient' as any,
              size: 'max' as any,
              borderWidth: 0,
              nodeWidth: 20
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                display: false
              },
              tooltip: {
                callbacks: {
                  label: (context: any) => {
                    const data = context.raw;
                    return `${data.from} → ${data.to}: ${data.flow} words`;
                  }
                }
              }
            }
          }
        });

        setChartInstance(newChart);
      } catch (error) {
        console.error('Chart.js Sankey error:', error);
      }
    };

    loadChartJS();

    return () => {
      if (chartInstance) {
        chartInstance.destroy();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusData, jlptData, flows]);

  // Calculate totals
  const totalWords = statusData.unknown + statusData.seen + statusData.known;

  return (
    <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-lg p-6">
      <div className="mb-6">
        <h3 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-2">
          Learning Status Flow Analysis
        </h3>
        <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
          Visualizing word mastery levels across JLPT categories using Chart.js
        </p>
      </div>

      {/* Legend Grid */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Side - Learning Status */}
        <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
          <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-3">
            Learning Status (Left)
          </h4>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#bf616a' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Unknown</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {statusData.unknown.toLocaleString()} words
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#ebcb8b' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Seen</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {statusData.seen.toLocaleString()} words
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#a3be8c' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Known</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {statusData.known.toLocaleString()} words
              </span>
            </div>
            <div className="pt-2 border-t border-gray-300 dark:border-[#4c566a]">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">Total:</span>
                <span className="text-sm font-bold text-gray-900 dark:text-[#eceff4]">
                  {totalWords.toLocaleString()} words
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side - JLPT Levels */}
        <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4">
          <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-3">
            JLPT Levels (Right)
          </h4>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#88c0d0' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">N5</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.n5.toLocaleString()} words total
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#a3be8c' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">N4</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.n4.toLocaleString()} words total
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#ebcb8b' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">N3</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.n3.toLocaleString()} words total
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#d08770' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">N2</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.n2.toLocaleString()} words total
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#bf616a' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">N1</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.n1.toLocaleString()} words total
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded" style={{ backgroundColor: '#b48ead' }}></div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Others</span>
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                {jlptData.others.toLocaleString()} words total
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Chart Container */}
      <div className="bg-white dark:bg-[#3b4252] rounded-lg p-4 h-[500px] border-2 border-blue-200 dark:border-[#5e81ac]">
        <canvas ref={chartRef}></canvas>
      </div>

      {/* Analysis Cards */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircleIcon className="h-5 w-5 text-green-600 dark:text-green-400" />
            <h5 className="text-sm font-semibold text-green-900 dark:text-green-300">
              Known Words
            </h5>
          </div>
          <p className="text-xs text-gray-700 dark:text-[#d8dee9]">
            {statusData.known.toLocaleString()} words fully mastered across all JLPT levels.
          </p>
        </div>

        <div className="bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <EyeIcon className="h-5 w-5 text-yellow-600 dark:text-yellow-400" />
            <h5 className="text-sm font-semibold text-yellow-900 dark:text-yellow-300">
              Seen Words
            </h5>
          </div>
          <p className="text-xs text-gray-700 dark:text-[#d8dee9]">
            {statusData.seen.toLocaleString()} words encountered but not yet mastered.
          </p>
        </div>

        <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <QuestionMarkCircleIcon className="h-5 w-5 text-red-600 dark:text-red-400" />
            <h5 className="text-sm font-semibold text-red-900 dark:text-red-300">
              Unknown Words
            </h5>
          </div>
          <p className="text-xs text-gray-700 dark:text-[#d8dee9]">
            {statusData.unknown.toLocaleString()} words not yet encountered.
          </p>
        </div>
      </div>

      {/* How to Read */}
      <div className="mt-6 bg-blue-50 dark:bg-[#5e81ac]/20 rounded-lg p-4">
        <div className="flex items-center gap-2 mb-2">
          <InformationCircleIcon className="h-5 w-5 text-blue-600 dark:text-[#88c0d0]" />
          <h4 className="text-sm font-semibold text-blue-900 dark:text-[#88c0d0]">
            How to Read This Flow Diagram
          </h4>
        </div>
        <ul className="text-xs text-gray-700 dark:text-[#d8dee9] space-y-1 list-disc list-inside">
          <li><strong>Left side:</strong> Your word learning status (Unknown/Seen/Known)</li>
          <li><strong>Right side:</strong> JLPT difficulty levels (N5→N1) plus words outside JLPT</li>
          <li><strong>Flow thickness:</strong> Number of words in that status for each JLPT level</li>
          <li><strong>Colors:</strong> Gradient from status color to JLPT level color</li>
          <li><strong>Hover:</strong> See exact word counts for each connection</li>
        </ul>
      </div>
    </div>
  );
}

/**
 * Generate default flow distribution if not provided
 * This creates a realistic distribution based on typical learning patterns
 */
function generateDefaultFlows(
  statusData: { unknown: number; seen: number; known: number },
  jlptData: { n5: number; n4: number; n3: number; n2: number; n1: number; others: number }
) {
  // Simple proportional distribution for demo purposes
  // In production, this would come from actual user data
  
  const flows = [];
  
  // Known words: Higher proficiency in easier levels
  flows.push(
    { from: 'Known' as const, to: 'N5' as const, value: Math.round(statusData.known * 0.10) },
    { from: 'Known' as const, to: 'N4' as const, value: Math.round(statusData.known * 0.17) },
    { from: 'Known' as const, to: 'N3' as const, value: Math.round(statusData.known * 0.24) },
    { from: 'Known' as const, to: 'N2' as const, value: Math.round(statusData.known * 0.28) },
    { from: 'Known' as const, to: 'N1' as const, value: Math.round(statusData.known * 0.15) },
    { from: 'Known' as const, to: 'Others' as const, value: Math.round(statusData.known * 0.06) }
  );
  
  // Seen words: More in intermediate levels
  flows.push(
    { from: 'Seen' as const, to: 'N5' as const, value: Math.round(statusData.seen * 0.02) },
    { from: 'Seen' as const, to: 'N4' as const, value: Math.round(statusData.seen * 0.05) },
    { from: 'Seen' as const, to: 'N3' as const, value: Math.round(statusData.seen * 0.12) },
    { from: 'Seen' as const, to: 'N2' as const, value: Math.round(statusData.seen * 0.24) },
    { from: 'Seen' as const, to: 'N1' as const, value: Math.round(statusData.seen * 0.43) },
    { from: 'Seen' as const, to: 'Others' as const, value: Math.round(statusData.seen * 0.14) }
  );
  
  // Unknown words: Heavily skewed toward advanced levels
  flows.push(
    { from: 'Unknown' as const, to: 'N5' as const, value: Math.round(statusData.unknown * 0.02) },
    { from: 'Unknown' as const, to: 'N4' as const, value: Math.round(statusData.unknown * 0.04) },
    { from: 'Unknown' as const, to: 'N3' as const, value: Math.round(statusData.unknown * 0.19) },
    { from: 'Unknown' as const, to: 'N2' as const, value: Math.round(statusData.unknown * 0.49) },
    { from: 'Unknown' as const, to: 'N1' as const, value: Math.round(statusData.unknown * 0.54) },
    { from: 'Unknown' as const, to: 'Others' as const, value: Math.round(statusData.unknown * 0.24) }
  );
  
  return flows;
}
