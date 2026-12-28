"use client";

import { useCallback, useRef, useState } from "react";
import { DocumentArrowUpIcon } from "@heroicons/react/24/outline";

interface Props {
  onFile: (file: File) => void;
  loading?: boolean;
}

export default function EpubDropzone({ onFile, loading}: Props) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file && /\.epub$/i.test(file.name)) onFile(file);
    },
    [onFile]
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      className={`flex flex-col items-center justify-center gap-3 w-full rounded-2xl border-2 border-dashed p-10 cursor-pointer transition-colors ${
        dragging
          ? "border-[#5e81ac] bg-[#5e81ac]/10 dark:border-[#88c0d0] dark:bg-[#3b4252]"
          : "border-gray-300 dark:border-[#4c566a] hover:border-[#5e81ac] dark:hover:border-[#5e81ac] bg-white dark:bg-[#3b4252]"
      }`}
    >
      <DocumentArrowUpIcon className="h-10 w-10 text-[#5e81ac] dark:text-[#88c0d0]" />
      <p className="text-sm font-medium text-gray-700 dark:text-[#eceff4]">
        {loading ? "Reading EPUB…" : "Drop a Japanese .epub here, or click to choose"}
      </p>
      <p className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-[#81a1c1]">
        Stays on your device - nothing is uploaded
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".epub,application/epub+zip"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
    </div>
  );
}
