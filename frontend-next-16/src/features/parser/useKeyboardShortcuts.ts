"use client";

import { useEffect } from "react";
import ReactPlayer from "react-player";

/* ────────────────────────────────────────────────────────────
 * useKeyboardShortcuts
 * ─────────────────────
 * Extracted from YouTubeComponent (~80 lines).
 * Also fixes the duplicate ArrowLeft / ArrowRight cases
 * that existed in the original (first case always matched,
 * making the Shift variants unreachable).
 *
 * Merged logic:
 *  • Arrow Left/Right  → previous / next subtitle
 *  • Shift + Left/Right → skip ±5 seconds
 *  • Arrow Up/Down → previous / next subtitle
 *  • Space → play / pause
 *  • R → replay current subtitle
 *  • S / Shift+S → save the line as a card (the player passes one saveLine)
 *  • [ / ] → playback speed down / up
 *  • P → toggle auto-pause at end of line
 *  • Escape → close keyboard help
 * ──────────────────────────────────────────────────────────── */

interface UseKeyboardShortcutsParams {
  playerRef: React.RefObject<ReactPlayer | null>;
  setIsPlaying: (fn: (prev: boolean) => boolean) => void;
  goToPreviousSubtitle: () => void;
  goToNextSubtitle: () => void;
  replayCurrentSubtitle: () => void;
  saveCurrentSentence: () => void;
  saveSentenceToBackend: () => void;
  handleSkipBackward: () => void;
  handleSkipForward: () => void;
  showKeyboardHelp: boolean;
  setShowKeyboardHelp: (fn: (prev: boolean) => boolean) => void;
  /** Optional: [ / ] playback-speed stepping */
  stepPlaybackRate?: (direction: -1 | 1) => void;
  /** Optional: P toggles auto-pause at end of line */
  toggleAutoPause?: () => void;
  /** Optional: Shift+R replays the line at 0.75× (shadowing) */
  slowReplay?: () => void;
  /** Optional: F toggles full screen with subtitles */
  toggleFullscreen?: () => void;
}

export function useKeyboardShortcuts({
  playerRef,
  setIsPlaying,
  goToPreviousSubtitle,
  goToNextSubtitle,
  replayCurrentSubtitle,
  saveCurrentSentence,
  saveSentenceToBackend,
  handleSkipBackward,
  handleSkipForward,
  showKeyboardHelp,
  setShowKeyboardHelp,
  stepPlaybackRate,
  toggleAutoPause,
  slowReplay,
  toggleFullscreen,
}: UseKeyboardShortcutsParams) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }
      // Browser and OS shortcuts stay theirs: Ctrl/Cmd+R reloaded nothing
      // (it replayed the line), Ctrl+S saved a sentence, Ctrl+P toggled
      // auto-pause. Shift is ours (Shift+arrows, Shift+R, Shift+S).
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Keys typed inside a modal sheet or dialog (settings, session recap)
      // belong to it, not to the player behind it.
      if (target.closest?.('[role="dialog"][aria-modal="true"]')) return;
      // A focused subtitle word owns arrows / Enter / Space (move between
      // words, open the word card) - see SubtitleWord.
      if (target.closest?.("[data-subtitle-word]") && [" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        return;
      }

      switch (e.key) {
        case " ":
          e.preventDefault();
          setIsPlaying((prev) => !prev);
          break;

        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey) {
            handleSkipBackward();
          } else {
            goToPreviousSubtitle();
          }
          break;

        case "ArrowRight":
          e.preventDefault();
          if (e.shiftKey) {
            handleSkipForward();
          } else {
            goToNextSubtitle();
          }
          break;

        case "ArrowUp":
          e.preventDefault();
          goToPreviousSubtitle();
          break;

        case "ArrowDown":
          e.preventDefault();
          goToNextSubtitle();
          break;

        case "r":
        case "R":
          e.preventDefault();
          if (e.shiftKey && slowReplay) slowReplay();
          else replayCurrentSubtitle();
          break;

        case "f":
        case "F":
          if (toggleFullscreen) {
            e.preventDefault();
            toggleFullscreen();
          }
          break;

        case "s":
        case "S":
          e.preventDefault();
          if (e.shiftKey) {
            saveSentenceToBackend();
          } else {
            saveCurrentSentence();
          }
          break;

        case "[":
          if (stepPlaybackRate) {
            e.preventDefault();
            stepPlaybackRate(-1);
          }
          break;

        case "]":
          if (stepPlaybackRate) {
            e.preventDefault();
            stepPlaybackRate(1);
          }
          break;

        case "p":
        case "P":
          if (toggleAutoPause) {
            e.preventDefault();
            toggleAutoPause();
          }
          break;

        // '?' help toggle removed: the page-level shortcut hook opens
        // ShortcutsHelpModal on Shift+/ - having both fire opened two
        // competing help surfaces at once.

        case "Escape":
          if (showKeyboardHelp) {
            e.preventDefault();
            setShowKeyboardHelp(() => false);
          }
          break;

        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    playerRef,
    setIsPlaying,
    goToPreviousSubtitle,
    goToNextSubtitle,
    replayCurrentSubtitle,
    saveCurrentSentence,
    saveSentenceToBackend,
    handleSkipBackward,
    handleSkipForward,
    showKeyboardHelp,
    setShowKeyboardHelp,
    stepPlaybackRate,
    toggleAutoPause,
    slowReplay,
    toggleFullscreen,
  ]);
}
