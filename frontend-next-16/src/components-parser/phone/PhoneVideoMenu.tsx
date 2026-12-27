"use client";

import {
  ArrowPathRoundedSquareIcon,
  BookmarkIcon,
  BookOpenIcon,
  DocumentTextIcon,
  FilmIcon,
  HomeIcon,
  PlayCircleIcon,
  QuestionMarkCircleIcon,
  ShareIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import { useParserStore } from "@/features/parser/store";
import { Popover } from "@headlessui/react";
import { ChartBarSquareIcon, EllipsisVerticalIcon, RectangleStackIcon } from "@heroicons/react/24/outline";
import BottomSheet, { SheetRow, SheetSection, SheetToggle } from "./BottomSheet";

interface PhoneVideoMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onChangeVideo?: () => void;
  onOpenTextReader?: () => void;
  isSaved: boolean;
  isSaving: boolean;
  saveMessage?: string;
  onSave: () => void;
  shareCopied: boolean;
  onShare: () => void;
  /** What this session added up to so far (the end-of-video recap, any time). */
  onRecap?: () => void;
  /** Phone watch view: the app bar is not shown above the video, so its
      links (home, library, dashboard, theme, account) are listed here. */
  siteNav?: boolean;
}

/** Video-level actions - the things that used to sit above/below the player.
    Phone: bottom sheet (default export). Desktop: VideoMenuPopover. */
export function VideoMenuPanel({
  onClose,
  onChangeVideo,
  onOpenTextReader,
  isSaved,
  isSaving,
  saveMessage,
  onSave,
  shareCopied,
  onShare,
  onRecap,
  siteNav = false,
}: Omit<PhoneVideoMenuProps, "isOpen">) {
  const darkMode = useParserStore((s) => s.darkMode);
  const toggleDarkMode = useParserStore((s) => s.toggleDarkMode);
  const navLink = "w-full min-h-[44px] flex items-center gap-3 px-2 -mx-2 rounded-lg text-sm text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors";
  const navIcon = "w-5 h-5 flex items-center justify-center text-gray-400 dark:text-[#81a1c1] flex-shrink-0";
  const setShowSubtitleInfo = useParserStore((s) => s.setShowSubtitleInfo);
  const setShowExamples = useParserStore((s) => s.setShowExamples);

  const run = (fn?: () => void) => () => {
    onClose();
    fn?.();
  };

  return (
    <>
      <SheetSection label="This video">
        {onChangeVideo && (
          <SheetRow icon={<ArrowPathRoundedSquareIcon className="w-5 h-5" />} label="Change video" onClick={run(onChangeVideo)} />
        )}
        {(isSaved ? (
            <a
              href="/my-podcasts"
              className="w-full min-h-[44px] flex items-center gap-3 px-2 -mx-2 rounded-lg text-sm text-green-700 dark:text-[#a3be8c] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
            >
              <BookmarkSolidIcon className="w-5 h-5" />
              <span className="flex-1">{saveMessage || "Saved - open my library"}</span>
            </a>
          ) : (
            <SheetRow
              icon={<BookmarkIcon className="w-5 h-5" />}
              label={isSaving ? "Saving…" : saveMessage || "Save to library"}
              onClick={onSave}
              disabled={isSaving}
            />
          ))}
        <SheetRow
          icon={<ShareIcon className="w-5 h-5" />}
          label={shareCopied ? "Link copied" : "Share link at this moment"}
          onClick={onShare}
        />
        {onRecap && (
          <SheetRow icon={<ChartBarSquareIcon className="w-5 h-5" />} label="Session recap" onClick={run(onRecap)} />
        )}
        {!isSaved && (
          <a
            href="/my-podcasts"
            className="w-full min-h-[44px] flex items-center gap-3 px-2 -mx-2 rounded-lg text-sm text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
          >
            <span className="w-5 h-5 flex items-center justify-center text-gray-400 dark:text-[#81a1c1]"><RectangleStackIcon className="w-5 h-5" /></span>
            <span className="flex-1">My library</span>
          </a>
        )}
      </SheetSection>

      <SheetSection label="More">
        {onOpenTextReader && (
          <SheetRow icon={<DocumentTextIcon className="w-5 h-5" />} label="Text reader" onClick={run(onOpenTextReader)} />
        )}
        <SheetRow icon={<PlayCircleIcon className="w-5 h-5" />} label="Example videos" onClick={run(() => setShowExamples(true))} />
        <SheetRow
          icon={<QuestionMarkCircleIcon className="w-5 h-5" />}
          label="How to get subtitles"
          onClick={run(() => setShowSubtitleInfo(true))}
        />
      </SheetSection>

      {siteNav && (
        <SheetSection label="Hanabira">
          <a href="/" className={navLink}>
            <span className={navIcon}><HomeIcon className="w-5 h-5" /></span>
            <span className="flex-1">Home</span>
          </a>
          <a href="/podcasts" className={navLink}>
            <span className={navIcon}><FilmIcon className="w-5 h-5" /></span>
            <span className="flex-1">Video library</span>
          </a>
          <a href="/user-dashboard" className={navLink}>
            <span className={navIcon}><Squares2X2Icon className="w-5 h-5" /></span>
            <span className="flex-1">Dashboard</span>
          </a>
          <a href="/my-vocabulary" className={navLink}>
            <span className={navIcon}><BookOpenIcon className="w-5 h-5" /></span>
            <span className="flex-1">My vocabulary</span>
          </a>
          <SheetToggle label="Dark theme" checked={darkMode} onChange={toggleDarkMode} />
        </SheetSection>
      )}
    </>
  );
}

export default function PhoneVideoMenu({ isOpen, onClose, ...p }: PhoneVideoMenuProps) {
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Video">
      <VideoMenuPanel onClose={onClose} siteNav {...p} />
    </BottomSheet>
  );
}

/** Desktop: the same menu in a popover under the ⋮ of the title row. */
export function VideoMenuPopover(p: Omit<PhoneVideoMenuProps, "isOpen" | "onClose">) {
  return (
    <Popover className="relative">
      <Popover.Button
        className="-mr-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
        aria-label="Video menu"
        title="Video menu"
      >
        <EllipsisVerticalIcon className="w-5 h-5" />
      </Popover.Button>
      <Popover.Panel className="absolute right-0 top-full mt-1 z-50 w-[320px] rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl px-4 pb-3 pt-1">
        {({ close }) => <VideoMenuPanel onClose={() => close()} {...p} />}
      </Popover.Panel>
    </Popover>
  );
}
