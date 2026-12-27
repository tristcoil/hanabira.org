// ------------- ultra small screens  ---------------------------- //


'use client';

import React, { ReactNode, useEffect, useState } from "react";

interface TabsProps {
  children: ReactNode[];
  activeTabIndex?: number;
  rightControl?: ReactNode; // Optional slot for controls like toggle switches
  onTabChange?: (index: number) => void; // Callback when active tab changes
  persistKey?: string; // localStorage key to persist active tab index
  // When true, drop the outer card chrome (bg/border/shadow/rounded) so the tabs
  // inherit the surface of a parent card instead of nesting a second rectangle.
  bare?: boolean;
  // Render only the active tab's content - no tab row, card or padding. The
  // phone immersion view uses it once a video is loaded (the other tab stays
  // reachable from the video menu).
  hideHeader?: boolean;
}

const Tabs: React.FC<TabsProps> = ({ children, activeTabIndex, rightControl, onTabChange, persistKey, bare, hideHeader }) => {
  // Filter out null, undefined, and false children (from conditional rendering)
  const validChildren = React.Children.toArray(children).filter(
    (child): child is React.ReactElement<{ label: string; group?: string }> =>
      React.isValidElement(child) && child.props != null && typeof (child.props as { label?: unknown }).label === 'string'
  );

  const [activeTab, setActiveTab] = useState(() => {
    if (activeTabIndex !== undefined) return activeTabIndex;
    if (persistKey && typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem(persistKey);
        if (saved !== null) return parseInt(saved, 10);
      } catch {}
    }
    return 0;
  });

  useEffect(() => {
    if (activeTabIndex !== undefined) {
      setActiveTab(activeTabIndex);
    }
  }, [activeTabIndex]);

  // Ensure activeTab is within valid bounds
  const safeActiveTab = Math.min(activeTab, validChildren.length - 1);

  if (hideHeader) return <>{validChildren[safeActiveTab]}</>;

  return (
    <div className={bare ? "dark:text-nord4" : "bg-white rounded-lg shadow-sm border border-gray-200 dark:bg-nord1 dark:border-nord3 dark:text-nord4"}>
      <div className="flex flex-wrap items-center justify-between gap-y-1 border-b border-gray-200 dark:border-nord3">
        <div className="flex gap-0.5 shrink-0 items-end">
          {validChildren.map((tab, index) => {
            const prevGroup = index > 0 ? validChildren[index - 1].props.group : undefined;
            const curGroup = tab.props.group;
            const showSeparator = index > 0 && curGroup && curGroup !== prevGroup;
            return (
              <React.Fragment key={index}>
                {showSeparator && (
                  <span className="flex items-center self-stretch mx-0.5 sm:mx-1 gap-1">
                    <span className="w-px h-3/5 bg-gray-300 dark:bg-nord3" />
                    <span className="text-[9px] sm:text-[10px] font-medium uppercase tracking-wide text-gray-400 dark:text-nord3 whitespace-nowrap select-none">
                      {curGroup}
                    </span>
                  </span>
                )}
                <button
                  className={`whitespace-nowrap text-xs sm:text-sm px-2 sm:px-3 md:px-4 py-2 -mb-px border-t border-l border-r rounded-t transition-colors ${
                    safeActiveTab === index
                      ? "text-[#5e81ac] dark:text-[#88c0d0] border-[#5e81ac] dark:border-[#5e81ac]/60 bg-transparent dark:bg-transparent"
                      : "text-gray-600 dark:text-nord6 border-transparent hover:text-[#5e81ac] hover:border-gray-300 dark:hover:text-[#88c0d0] dark:hover:border-nord3"
                  }`}
                  onClick={() => {
                    setActiveTab(index);
                    onTabChange?.(index);
                    if (persistKey) {
                      try { window.localStorage.setItem(persistKey, String(index)); } catch {}
                    }
                  }}
                >
                  {tab.props.label}
                </button>
              </React.Fragment>
            );
          })}
        </div>
        {rightControl && (
          <div className="px-1.5 py-0.5 flex items-center">
            {rightControl}
          </div>
        )}
      </div>
      <div className="p-1.5 sm:p-2 md:p-3">
        {validChildren[safeActiveTab]}
      </div>
    </div>
  );
};

export default Tabs;
