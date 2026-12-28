"use client";

import { useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";

/**
 * Relation type → human-readable Japanese label shown on hover.
 */
const RELATION_LABELS: Record<string, string> = {
  shared_kanji: "共通漢字",
  compound: "複合語",
  synonym: "類義語",
  antonym: "対義語",
  shared_reading: "同音",
};

/**
 * Custom edge for the Knowledge Map.
 *
 * Features:
 * - Color-coded by relation type (via style.stroke passed from parent)
 * - Width scales with `data.strength` (0.0 – 1.0)
 * - Shows relation label + shared kanji on hover
 */
export default function KnowledgeEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  data,
  label,
  markerEnd,
}: EdgeProps) {
  const [hovered, setHovered] = useState(false);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const strength: number = (data as any)?.strength ?? 0.5;
  const relationType: string = (data as any)?.relationType ?? "";
  const sharedKanji: string = (data as any)?.sharedKanji ?? (label as string) ?? "";

  // Base width scaled by strength (min 1, max 3.5)
  const baseWidth = 1 + strength * 2.5;
  const strokeWidth = hovered ? baseWidth + 1 : baseWidth;
  const opacity = hovered ? 0.9 : (style as any)?.opacity ?? 0.6;

  const relationLabel =
    RELATION_LABELS[relationType] || relationType;

  return (
    <>
      {/* Invisible wider path for easier hover targeting */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{ cursor: "pointer" }}
      />

      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          strokeWidth,
          opacity,
          transition: "stroke-width 0.15s, opacity 0.15s",
        }}
      />

      {/* Hover tooltip */}
      {hovered && (relationLabel || sharedKanji) && (
        <EdgeLabelRenderer>
          <div
            className="absolute pointer-events-none px-2 py-1 rounded-md text-[10px] font-medium shadow-md border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9]"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              zIndex: 1000,
            }}
          >
            {relationLabel && <span>{relationLabel}</span>}
            {sharedKanji && (
              <span className="ml-1 text-[#5e81ac] dark:text-[#88c0d0] font-bold">
                {sharedKanji}
              </span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
