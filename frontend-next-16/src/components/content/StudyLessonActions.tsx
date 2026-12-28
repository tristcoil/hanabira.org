"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import {
  CheckCircleIcon,
  PlusCircleIcon,
} from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid } from "@heroicons/react/24/solid";
import type { Lesson, Series } from "@/data/courseCatalog";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";
import {
  isLessonCompleted,
  markLessonVisited,
  PROGRESS_EVENT,
  toggleLessonCompleted,
} from "@/utils/contentProgress";

/** After a clone: every knowledge surface hears about the new cards. */
function afterCloneWrite(collection: string): void {
  if (collection === "grammars") invalidateGrammarStatus();
  else notifyWordStatusWritten();
}

/**
 * Action row for lesson pages: marks the lesson visited (feeds the
 * "Continue where you left off" strip on /content), lets the user toggle
 * completion, and clones the lesson's items into their SRS deck. With
 * `inDeck` (every item already carded) the add button gives way to a quiet
 * "In your reviews".
 */
export default function StudyLessonActions({
  series,
  lesson,
  inDeck = false,
}: {
  series: Series;
  lesson: Lesson;
  inDeck?: boolean;
}) {
  const { user } = useUser();
  const userId = user?.sub || "";
  const { showToast } = useToast();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [completed, setCompleted] = useState(false);
  const [cloning, setCloning] = useState(false);

  useEffect(() => {
    if (userId) getTokens(setTokens);
  }, [user, userId]);

  useEffect(() => {
    markLessonVisited({
      seriesId: series.id,
      lessonHref: lesson.href,
      lessonTitle: lesson.title,
      seriesTitle: series.title,
    });
    const refresh = () => setCompleted(isLessonCompleted(lesson.href));
    refresh();
    window.addEventListener(PROGRESS_EVENT, refresh);
    return () => window.removeEventListener(PROGRESS_EVENT, refresh);
  }, [series, lesson]);

  const handleClone = async () => {
    if (!lesson.clone) return;
    if (!tokens.idToken) {
      showToast({
        type: "info",
        message: "Not ready yet",
        description: "Please try again in a moment.",
      });
      return;
    }
    setCloning(true);
    try {
      await makeAuthenticatedRequest(
        "POST",
        `/f-api/v1/clone-static-collection-${lesson.clone.collection}`,
        tokens.idToken,
        {
          userId,
          collection: lesson.clone.collection,
          p_tag: lesson.clone.p_tag,
          s_tag: lesson.clone.s_tag,
        }
      );
      afterCloneWrite(lesson.clone.collection);
      showToast({
        type: "success",
        message: "Added to your SRS deck",
        description: `${lesson.itemCount} ${series.itemLabel} from “${lesson.title}” are ready in Flashcards.`,
      });
    } catch {
      showToast({
        type: "error",
        message: "Could not add to SRS",
        description: "Something went wrong - please try again.",
      });
    } finally {
      setCloning(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {lesson.clone && inDeck && (
        <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          <CheckCircleIcon className="w-4 h-4" aria-hidden="true" />
          In your reviews
        </span>
      )}
      {lesson.clone && !inDeck && (
        <button
          onClick={handleClone}
          disabled={cloning}
          className={
            cloning
              ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
              : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] transition-colors"
          }
        >
          <PlusCircleIcon className="w-4 h-4" />
          {cloning ? "Adding…" : "Add to SRS"}
        </button>
      )}
      <button
        onClick={() => toggleLessonCompleted(lesson.href)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm border transition-colors ${
          completed
            ? "bg-green-50 dark:bg-[#a3be8c]/30 border-green-300 dark:border-[#a3be8c]/50 text-green-700 dark:text-[#a3be8c]"
            : "bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
        }`}
      >
        {completed ? (
          <CheckCircleSolid className="w-4 h-4" />
        ) : (
          <CheckCircleIcon className="w-4 h-4" />
        )}
        {completed ? "Completed" : "Mark complete"}
      </button>
    </div>
  );
}
