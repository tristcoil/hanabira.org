"use client";

import React from "react";

export type MapComplexity = "basic" | "standard";

const TIERS: { value: MapComplexity; label: string; icon: React.ReactNode }[] = [
  {
    value: "basic",
    label: "Basic",
    icon: (
      <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
        <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    value: "standard",
    label: "Standard",
    icon: (
      <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
        <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6 1a5 5 0 0 1 0 10" fill="currentColor" />
      </svg>
    ),
  },
];

interface Props {
  value: MapComplexity;
  onChange: (v: MapComplexity) => void;
}

export default function MapComplexityToggle({ value, onChange }: Props) {
  return (
    <div className="flex items-center rounded-lg bg-gray-100 dark:bg-[#2e3440] p-0.5 border border-gray-200 dark:border-[#4c566a]">
      {TIERS.map((t) => {
        const active = value === t.value;
        return (
          <button
            key={t.value}
            onClick={() => onChange(t.value)}
            title={`${t.label} view`}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
              active
                ? "bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] shadow-sm"
                : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#d8dee9]"
            }`}
          >
            {t.icon}
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
