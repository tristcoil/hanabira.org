"use client";

import { memo } from "react";
import { Handle, Position } from "@xyflow/react";

interface VideoGroupNodeData {
  title: string;
  wordCount: number;
  videoUrl?: string;
}

function VideoGroupNode({ data }: { data: VideoGroupNodeData }) {
  return (
    <div
      className="
        px-4 py-3 rounded-xl shadow-md border-2
        border-[#5e81ac]/60 dark:border-[#5e81ac]/80
        bg-gradient-to-br from-[#5e81ac]/10 via-white to-[#88c0d0]/10
        dark:from-[#5e81ac]/20 dark:via-[#3b4252] dark:to-[#88c0d0]/15
        min-w-[200px] max-w-[280px]
        hover:shadow-lg transition-shadow cursor-default select-none
      "
    >
      {/* Video icon + title */}
      <div className="flex items-start gap-2">
        <div className="flex-shrink-0 mt-0.5 w-7 h-7 rounded-lg bg-[#5e81ac]/20 dark:bg-[#5e81ac]/30 flex items-center justify-center">
          <svg className="w-4 h-4 text-[#5e81ac] dark:text-[#88c0d0]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-800 dark:text-[#eceff4] leading-snug line-clamp-2">
            {data.title}
          </div>
          <div className="flex items-center gap-1 mt-1">
            <svg className="w-3 h-3 text-[#a3be8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
            <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
              {data.wordCount} {data.wordCount === 1 ? "word" : "words"} mined
            </span>
          </div>
        </div>
      </div>

      {/* Bottom handle only - words connect from this node downward */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-2 !h-2 !bg-[#5e81ac] !border-[#88c0d0]"
      />
    </div>
  );
}

export default memo(VideoGroupNode);
