"use client";

// Drag/tap/type building blocks for the grammar quiz exercises.

import React, { useEffect } from "react";
import { useDrag, useDrop, useDragLayer, DragSourceMonitor, DropTargetMonitor } from "react-dnd";
import { getEmptyImage } from "react-dnd-html5-backend";
import { CheckIcon as HeroCheckIcon, XMarkIcon } from "@heroicons/react/24/solid";
import type { WordType, BlankSentenceItem } from "@/data/grammar-quiz";
import { useFurigana } from "./furigana";

export const CheckIcon = () => <HeroCheckIcon className="w-4 h-4" />;
export const XIcon = () => <XMarkIcon className="w-4 h-4" />;

// -------------------------
// Custom Drag Layer (for touch preview)
// -------------------------

const layerStyles: React.CSSProperties = {
  position: "fixed",
  pointerEvents: "none",
  zIndex: 100,
  left: 0,
  top: 0,
  width: "100%",
  height: "100%",
};

function getItemStyles(
  initialOffset: { x: number; y: number } | null,
  currentOffset: { x: number; y: number } | null
) {
  if (!initialOffset || !currentOffset) {
    return { display: "none" };
  }
  const { x, y } = currentOffset;
  const transform = `translate(${x}px, ${y}px)`;
  return {
    transform,
    WebkitTransform: transform,
  };
}

export const CustomDragLayer: React.FC = () => {
  const { itemType, isDragging, item, initialOffset, currentOffset } =
    useDragLayer((monitor) => ({
      item: monitor.getItem() as WordType | null,
      itemType: monitor.getItemType(),
      initialOffset: monitor.getInitialSourceClientOffset(),
      currentOffset: monitor.getSourceClientOffset(),
      isDragging: monitor.isDragging(),
    }));

  if (!isDragging || itemType !== "WORD" || !item) {
    return null;
  }

  return (
    <div style={layerStyles}>
      <div style={getItemStyles(initialOffset, currentOffset)}>
        <div className="inline-block p-3 rounded-xl border-2 shadow-xl text-lg font-medium bg-indigo-50 dark:bg-[#5e81ac] border-indigo-200 dark:border-[#81a1c1] text-gray-800 dark:text-[#eceff4]">
          {item.content}
        </div>
      </div>
    </div>
  );
};

// -------------------------
// Word chip (draggable + tap/keyboard to place)
// -------------------------

export const Word: React.FC<{ word: WordType; onTap: (word: WordType) => void }> = ({
  word,
  onTap,
}) => {
  const { showFurigana, furiganaCache } = useFurigana();
  const [{ isDragging }, drag, preview] = useDrag({
    type: "WORD",
    item: { ...word, fromWordBank: true },
    collect: (m: DragSourceMonitor) => ({ isDragging: m.isDragging() }),
  });

  // Use empty image as drag preview (we render our own via CustomDragLayer)
  useEffect(() => {
    preview(getEmptyImage(), { captureDraggingState: true });
  }, [preview]);

  const furigana = showFurigana ? furiganaCache[word.content] : undefined;

  return drag(
    <button
      type="button"
      onClick={() => onTap(word)}
      aria-label={`Place ${word.content} into the next empty blank`}
      className={`inline-flex items-center px-3 py-2 m-1 rounded-lg cursor-grab active:cursor-grabbing
        bg-white dark:bg-[#3b4252] border-2 border-gray-200 dark:border-[#4c566a]
        text-gray-800 dark:text-[#eceff4] font-medium
        shadow-sm hover:shadow-md hover:border-indigo-300 dark:hover:border-[#5e81ac]
        hover:bg-indigo-50 dark:hover:bg-[#434c5e]
        focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]
        transition-all duration-200 select-none
        ${isDragging
          ? "opacity-50 scale-95 shadow-lg ring-2 ring-indigo-400 dark:ring-[#88c0d0]"
          : "opacity-100"
        }`}
    >
      {furigana && furigana !== word.content ? (
        <span dangerouslySetInnerHTML={{ __html: furigana }} className="furigana-text" />
      ) : (
        word.content
      )}
    </button>
  );
};

// -------------------------
// Blank drop target (tap a filled blank to return its word)
// -------------------------

export const Blank: React.FC<{
  index: number;
  blank: BlankSentenceItem;
  onDropWord: (w: WordType, i: number) => void;
  onReturnWordToBank: (w: WordType, i: number) => void;
}> = ({ index, blank, onDropWord, onReturnWordToBank }) => {
  const { showFurigana, furiganaCache } = useFurigana();
  const [{ isOver }, drop] = useDrop({
    accept: "WORD",
    drop: (item: WordType) => onDropWord(item, index),
    collect: (m: DropTargetMonitor) => ({ isOver: m.isOver() }),
  });

  const [{ isDragging }, drag, preview] = useDrag({
    type: "WORD",
    item: blank.content
      ? { ...blank.content, fromBlankIndex: index }
      : ({} as WordType),
    canDrag: Boolean(blank.content),
    end: (_item, monitor) => {
      if (!monitor.didDrop() && blank.content) {
        onReturnWordToBank(blank.content, index);
      }
    },
    collect: (m: DragSourceMonitor) => ({ isDragging: m.isDragging() }),
  });

  // Use empty image as drag preview (we render our own via CustomDragLayer)
  useEffect(() => {
    preview(getEmptyImage(), { captureDraggingState: true });
  }, [preview]);

  const getBlankStyles = () => {
    if (!blank.content) {
      return isOver
        ? "bg-indigo-100 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#88c0d0] border-dashed"
        : "bg-gray-50 dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] border-dashed";
    }
    if (blank.isCorrect) {
      return "bg-emerald-100 dark:bg-[#a3be8c]/20 border-emerald-400 dark:border-[#a3be8c]";
    }
    return "bg-red-100 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a]";
  };

  const furigana = blank.content && showFurigana ? furiganaCache[blank.content.content] : undefined;

  const inner = blank.content ? (
    drag(
      <button
        type="button"
        onClick={() => blank.content && onReturnWordToBank(blank.content, index)}
        aria-label={`Return ${blank.content.content} to the word bank`}
        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md cursor-grab active:cursor-grabbing
          font-medium transition-all duration-200
          focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]
          ${blank.isCorrect
            ? "text-emerald-800 dark:text-[#a3be8c]"
            : "text-red-800 dark:text-[#bf616a]"
          }
          ${isDragging ? "opacity-50 scale-95" : "opacity-100"}
        `}
      >
        {blank.isCorrect ? (
          <span className="text-emerald-600 dark:text-[#a3be8c]"><CheckIcon /></span>
        ) : (
          <span className="text-red-600 dark:text-[#bf616a]"><XIcon /></span>
        )}
        {furigana && furigana !== blank.content.content ? (
          <span dangerouslySetInnerHTML={{ __html: furigana }} className="furigana-text" />
        ) : (
          blank.content.content
        )}
      </button>
    )
  ) : (
    <span className="text-gray-400 dark:text-[#616e88] text-sm italic px-2">
      {isOver ? "Drop here" : "___"}
    </span>
  );

  return drop(
    <span
      className={`relative inline-flex items-center justify-center min-w-[100px] min-h-[40px] mx-1 my-1
        rounded-lg border-2 transition-all duration-200
        ${getBlankStyles()}
        ${isOver ? "scale-105 shadow-md" : ""}
      `}
    >
      {inner}
    </span>
  );
};

// -------------------------
// Typed blank for "type answers" hard mode
// -------------------------

export const TypedBlank: React.FC<{
  blank: BlankSentenceItem;
  answer: string;
  wrong: boolean;
  correctLength: number;
  onChange: (v: string) => void;
  onEnter: () => void;
}> = ({ blank, answer, wrong, correctLength, onChange, onEnter }) => {
  if (blank.isCorrect && blank.content) {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1.5 mx-1 my-1 rounded-lg border-2 font-medium bg-emerald-100 dark:bg-[#a3be8c]/20 border-emerald-400 dark:border-[#a3be8c] text-emerald-800 dark:text-[#a3be8c]">
        <span className="text-emerald-600 dark:text-[#a3be8c]"><CheckIcon /></span>
        {blank.content.content}
      </span>
    );
  }
  return (
    <input
      type="text"
      value={answer}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onEnter();
      }}
      lang="ja"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      aria-label="Type the missing words"
      placeholder="答え"
      style={{ width: `${Math.min(22, Math.max(6, correctLength + 2))}em`, maxWidth: "100%" }}
      className={`inline-block mx-1 my-1 px-3 py-1.5 rounded-lg border-2 text-lg
        bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4]
        placeholder-gray-400 dark:placeholder-[#81a1c1]
        focus:outline-none focus:ring-2 focus:ring-indigo-500/40 dark:focus:ring-[#88c0d0]/40
        ${wrong
          ? "border-red-400 dark:border-[#bf616a] focus:border-red-400 dark:focus:border-[#bf616a]"
          : "border-gray-300 dark:border-[#4c566a] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
        }`}
    />
  );
};
