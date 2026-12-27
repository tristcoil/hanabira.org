'use client';

// The personal library shelf shown above the manga reader's dropzone. It is
// rendered from IndexedDB records only - covers are small thumbnails made on
// this device, and the pages themselves are never stored anywhere
// (docs/MANGA_LIBRARY_PLAN.md). A volume opens instantly when this tab still
// holds its files or its folder is linked; otherwise it asks for the files.
//
// Volumes that came out of one series folder collapse into a single series
// card - the shelf has to stay calm at 150 volumes, so the series is what you
// see first and its volumes are one click in.

import { useEffect, useState } from 'react';
import {
  BookOpenIcon,
  TrashIcon,
  RectangleStackIcon,
  PencilIcon,
  FolderOpenIcon,
  ArchiveBoxIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloudIcon,
} from '@heroicons/react/24/outline';
import type { MangaVolumeRecord } from './db';
import {
  getSession,
  getTodayStats,
  sumVolumes,
  formatChars,
  formatReadingTime,
  formatSpeed,
  charsPerHour,
  type DayStats,
  type SessionStats,
} from './readingStats';

interface Props {
  volumes: MangaVolumeRecord[];
  onOpen: (volume: MangaVolumeRecord) => void;
  onRemove: (id: string) => void;
  onRename: (id: string, title: string) => void;
  /** Open the prep list for these volumes (a series card passes all of them). */
  onShowWords: (title: string, volumes: MangaVolumeRecord[]) => void;
  /** Go over the words mined from these volumes before reading on. */
  onReview: (title: string, volumes: MangaVolumeRecord[]) => void;
  /** Volumes whose files this tab still holds - they open without a file pick. */
  readyIds?: Set<string>;
  /** Share of each volume's words the reader already knows, by volume id. */
  coverage?: Record<string, number>;
}

interface CardState {
  confirmId: string | null;
  setConfirmId: (id: string | null) => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  draftTitle: string;
  setDraftTitle: (t: string) => void;
}

function relativeTime(ts: number): string {
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months <= 1 ? 'a month ago' : `${months} months ago`;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function progressOf(v: MangaVolumeRecord): number {
  return v.pageCount > 0 ? Math.min(1, (v.lastPage + 1) / v.pageCount) : 0;
}

/** Characters read in a volume - across every device when the shelf is synced. */
function charsOf(v: MangaVolumeRecord): number {
  return Math.max(v.charsRead ?? 0, v.remoteTotals?.chars ?? 0);
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
}

const COVER_CLASSES =
  'w-full h-full object-cover object-top opacity-80 saturate-[.85] dark:brightness-[.8] transition-all group-hover:opacity-100 group-hover:saturate-100';

function Cover({ volume, children }: { volume: MangaVolumeRecord; children?: React.ReactNode }) {
  return (
    <div className="relative aspect-[2/3] w-full rounded-lg overflow-hidden bg-gray-100 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] flex items-center justify-center">
      {volume.cover ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={volume.cover} alt="" loading="lazy" className={COVER_CLASSES} />
      ) : (
        <BookOpenIcon className="h-8 w-8 text-gray-300 dark:text-[#4c566a]" />
      )}
      {children}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
}

/** How this volume will open: instantly, from kept pages, or after one click. */
function OpenHint({ volume, ready }: { volume: MangaVolumeRecord; ready: boolean }) {
  if (volume.remoteOnly && !ready) {
    return (
      <span
        className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-blue-50/90 dark:bg-[#5e81ac]/40 text-blue-700 dark:text-[#88c0d0]"
        title="Read on another device - open its files here and it continues where you left off"
      >
        <CloudIcon className="h-3 w-3" />
        Other device
      </span>
    );
  }
  const cached = Boolean(volume.cached);
  const linked = Boolean(volume.dirHandle);
  if (!ready && !cached && !linked) return null;
  const label = ready ? 'Ready' : cached ? 'Saved' : 'Linked';
  const title = ready
    ? 'Its files are still loaded in this tab - opens instantly'
    : cached
      ? `Its pages are kept on this device${volume.cachedBytes ? ` (${formatBytes(volume.cachedBytes)})` : ''} - opens instantly`
      : 'Its folder is linked - opens without picking files';
  return (
    <span
      className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-green-50/90 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
      title={title}
    >
      {!ready && cached && <ArchiveBoxIcon className="h-3 w-3" />}
      {!ready && !cached && linked && <FolderOpenIcon className="h-3 w-3" />}
      {label}
    </span>
  );
}

function VolumeCard({
  volume,
  ready,
  onOpen,
  onRemove,
  onRename,
  onShowWords,
  onReview,
  known,
  state,
}: {
  volume: MangaVolumeRecord;
  ready: boolean;
  /** Percent of this volume's words the reader knows, when it is computable. */
  known?: number;
  onOpen: (v: MangaVolumeRecord) => void;
  onRemove: (id: string) => void;
  onRename: (id: string, title: string) => void;
  /** Open the prep list for these volumes (a series card passes all of them). */
  onShowWords: (title: string, volumes: MangaVolumeRecord[]) => void;
  onReview: (title: string, volumes: MangaVolumeRecord[]) => void;
  state: CardState;
}) {
  const { confirmId, setConfirmId, editingId, setEditingId, draftTitle, setDraftTitle } = state;
  const confirming = confirmId === volume.id;
  const editing = editingId === volume.id;
  const instant = ready || Boolean(volume.cached) || Boolean(volume.dirHandle);
  const progress = progressOf(volume);

  const commitRename = () => {
    const next = draftTitle.trim();
    setEditingId(null);
    if (next) onRename(volume.id, next);
  };

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => onOpen(volume)}
        title={instant ? `Open ${volume.title}` : `Continue ${volume.title} - reopen its files`}
        className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] rounded-lg"
      >
        <Cover volume={volume}>
          <OpenHint volume={volume} ready={ready} />
        </Cover>
      </button>

      {editing ? (
        <input
          autoFocus
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') setEditingId(null);
          }}
          aria-label={`Rename ${volume.title}`}
          maxLength={120}
          className="mt-2 block w-full rounded-md py-1 px-2 text-sm border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
        />
      ) : (
        <button
          type="button"
          onClick={() => onOpen(volume)}
          className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] rounded-md"
        >
          <p className="mt-2 text-sm font-medium text-gray-900 dark:text-[#eceff4] line-clamp-2 break-words">
            {volume.title || 'Untitled volume'}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
            {volume.pageCount > 0 ? `Page ${volume.lastPage + 1} of ${volume.pageCount}` : 'Not started'}
            {charsOf(volume) ? ` · ${formatChars(charsOf(volume))}字` : ''}
          </p>
          {typeof known === 'number' && (
            <p
              className={`mt-0.5 text-[10px] font-medium ${
                known >= 90
                  ? 'text-green-700 dark:text-[#a3be8c]'
                  : known >= 80
                    ? 'text-sky-700 dark:text-[#88c0d0]'
                    : 'text-orange-700 dark:text-[#d08770]'
              }`}
              title="Share of the words in this volume you already know - higher is easier to read"
            >
              {known}% known
            </p>
          )}
          {progress > 0 && (
            <div className="mt-1 h-1 w-full rounded-full bg-gray-200 dark:bg-[#4c566a] overflow-hidden">
              <div
                className="h-full bg-indigo-500 dark:bg-[#5e81ac]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          )}
          <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">{relativeTime(volume.updatedAt)}</p>
        </button>
      )}

      {((volume.vocab?.length ?? 0) > 0 || volume.isSample) && (
        <button
          type="button"
          onClick={() => onShowWords(volume.title || 'This volume', [volume])}
          title="The words worth learning before you read this"
          className="mt-1 block text-xs font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
        >
          {volume.vocab?.length ? `${volume.vocab.length} words →` : 'Words →'}
        </button>
      )}
      {(volume.mined?.length ?? 0) > 0 && (
        <button
          type="button"
          onClick={() => onReview(volume.title || 'This volume', [volume])}
          title="Go over the words you carded from this volume"
          className="mt-0.5 block text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
        >
          Review {volume.mined!.length} carded →
        </button>
      )}

      {/* Rename: the derived title is a file name, not what the volume is called */}
      {!editing && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Rename ${volume.title}`}
          title="Rename this volume"
          onClick={(e) => {
            e.stopPropagation();
            setDraftTitle(volume.title || '');
            setEditingId(volume.id);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            setDraftTitle(volume.title || '');
            setEditingId(volume.id);
          }}
          className="absolute top-1.5 left-1.5 cursor-pointer rounded-md px-1.5 py-1 text-xs backdrop-blur-sm bg-white/80 dark:bg-[#3b4252]/80 text-gray-400 dark:text-[#81a1c1] opacity-70 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-all"
        >
          <PencilIcon className="h-4 w-4" />
        </span>
      )}

      {/* Remove: two-step, so a mis-tap never drops a volume's OCR */}
      <span
        role="button"
        tabIndex={0}
        aria-label={confirming ? `Confirm removing ${volume.title}` : `Remove ${volume.title} from your library`}
        onClick={(e) => {
          e.stopPropagation();
          if (confirming) {
            onRemove(volume.id);
            setConfirmId(null);
          } else {
            setConfirmId(volume.id);
          }
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          if (confirming) {
            onRemove(volume.id);
            setConfirmId(null);
          } else {
            setConfirmId(volume.id);
          }
        }}
        onBlur={() => confirming && setConfirmId(null)}
        className={`absolute top-1.5 right-1.5 cursor-pointer rounded-md px-1.5 py-1 text-xs backdrop-blur-sm transition-all ${
          confirming
            ? 'bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a] opacity-100'
            : 'bg-white/80 dark:bg-[#3b4252]/80 text-gray-400 dark:text-[#81a1c1] opacity-70 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 dark:hover:text-[#bf616a]'
        }`}
      >
        {confirming ? 'Remove?' : <TrashIcon className="h-4 w-4" />}
      </span>
    </div>
  );
}

interface SeriesEntry {
  kind: 'series';
  key: string;
  title: string;
  volumes: MangaVolumeRecord[];
  updatedAt: number;
}
interface VolumeEntry {
  kind: 'volume';
  key: string;
  volume: MangaVolumeRecord;
  updatedAt: number;
}
type ShelfEntry = SeriesEntry | VolumeEntry;

/** One card per series (two volumes or more), one per loose volume. */
function buildEntries(volumes: MangaVolumeRecord[]): ShelfEntry[] {
  const bySeries = new Map<string, MangaVolumeRecord[]>();
  const loose: MangaVolumeRecord[] = [];
  for (const v of volumes) {
    const series = v.seriesTitle?.trim();
    if (!series) { loose.push(v); continue; }
    const list = bySeries.get(series);
    if (list) list.push(v);
    else bySeries.set(series, [v]);
  }
  const entries: ShelfEntry[] = [];
  for (const [title, list] of bySeries) {
    if (list.length < 2) { loose.push(...list); continue; }
    entries.push({
      kind: 'series',
      key: `series:${title}`,
      title,
      volumes: list.slice().sort((a, b) => naturalCompare(a.title, b.title)),
      updatedAt: Math.max(...list.map((v) => v.updatedAt)),
    });
  }
  for (const v of loose) {
    entries.push({ kind: 'volume', key: v.id, volume: v, updatedAt: v.updatedAt });
  }
  return entries.sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function MangaShelf({ volumes, onOpen, onRemove, onRename, onShowWords, onReview, readyIds, coverage }: Props) {
  // Today's totals come from localStorage, so they are read after mount - a
  // server render has no idea how much you read today.
  const [today, setToday] = useState<DayStats | null>(null);
  const [session, setSession] = useState<SessionStats | null>(null);
  useEffect(() => { setToday(getTodayStats()); setSession(getSession()); }, [volumes]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (!volumes.length) return null;

  const state: CardState = { confirmId, setConfirmId, editingId, setEditingId, draftTitle, setDraftTitle };
  const allTime = sumVolumes(
    volumes.map((v) => ({
      charsRead: charsOf(v),
      pagesRead: Math.max(v.pagesRead ?? 0, v.remoteTotals?.pages ?? 0),
      activeMs: Math.max(v.activeMs ?? 0, v.remoteTotals?.ms ?? 0),
    }))
  );
  const entries = buildEntries(volumes);
  const isReady = (id: string) => readyIds?.has(id) ?? false;

  return (
    <section className="w-full max-w-5xl mb-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <RectangleStackIcon className="w-5 h-5 mr-2" />
          Your library
        </h2>
        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
          {volumes.length} volume{volumes.length !== 1 ? 's' : ''} · kept in this browser
        </span>
      </div>

      {/* Reading totals: characters read (文字数, the number this community keeps
          score with), time and speed. The last session only shows when it says
          something today's line does not. */}
      {(allTime.chars > 0 || (today?.chars ?? 0) > 0) && (
        <div className="px-4 pt-3 sm:px-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          {today && today.chars > 0 && (
            <span title={`${today.chars.toLocaleString()} characters across ${plural(today.pages, 'page')} today`}>
              <span className="font-medium text-gray-700 dark:text-[#d8dee9]">Today</span>{' '}
              {formatChars(today.chars)}字
              {today.ms > 60_000 ? ` · ${formatReadingTime(today.ms)}` : ''}
              {charsPerHour(today.chars, today.ms) ? ` · ${formatSpeed(charsPerHour(today.chars, today.ms)!)}` : ''}
            </span>
          )}
          {session && session.pages > 0 && Date.now() - session.lastAt < 86_400_000 && session.chars !== today?.chars && (
            <span>
              <span className="font-medium text-gray-700 dark:text-[#d8dee9]">Last session</span>{' '}
              {plural(session.pages, 'page')}
              {session.chars > 0 ? ` · ${formatChars(session.chars)}字` : ''}
              {session.ms > 60_000 ? ` · ${formatReadingTime(session.ms)}` : ''}
              {session.mined > 0 ? ` · ${session.mined} carded` : ''}
            </span>
          )}
          {allTime.chars > 0 && (
            <span title={`${allTime.chars.toLocaleString()} characters across every volume on this shelf`}>
              <span className="font-medium text-gray-700 dark:text-[#d8dee9]">All time</span>{' '}
              {formatChars(allTime.chars)}字
              {allTime.pages > 0 ? ` · ${plural(allTime.pages, 'page')}` : ''}
              {charsPerHour(allTime.chars, allTime.ms) ? ` · ${formatSpeed(charsPerHour(allTime.chars, allTime.ms)!)}` : ''}
            </span>
          )}
        </div>
      )}

      <div className="px-4 py-5 sm:p-6 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-4">
        {entries.map((entry) => {
          if (entry.kind === 'volume') {
            return (
              <VolumeCard
                key={entry.key}
                volume={entry.volume}
                ready={isReady(entry.volume.id)}
                onOpen={onOpen}
                onRemove={onRemove}
                onRename={onRename}
                onShowWords={onShowWords}
                onReview={onReview}
                known={coverage?.[entry.volume.id]}
                state={state}
              />
            );
          }

          const latest = entry.volumes.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
          const open = expanded[entry.key] ?? false;
          const readyCount = entry.volumes.filter((v) => isReady(v.id) || v.cached || v.dirHandle).length;
          return (
            <div key={entry.key} className="contents">
              <div className="group relative">
                <button
                  type="button"
                  onClick={() => onOpen(latest)}
                  title={`Continue ${latest.title}`}
                  className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] rounded-lg"
                >
                  <Cover volume={latest}>
                    <OpenHint volume={latest} ready={isReady(latest.id)} />
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-white/85 dark:bg-[#3b4252]/85 text-gray-600 dark:text-[#d8dee9]">
                      {entry.volumes.length} vols
                    </span>
                  </Cover>
                  <p className="mt-2 text-sm font-medium text-gray-900 dark:text-[#eceff4] line-clamp-2 break-words">
                    {entry.title}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1] line-clamp-1">
                    {latest.title} · page {latest.lastPage + 1}
                  </p>
                  {progressOf(latest) > 0 && (
                    <div className="mt-1 h-1 w-full rounded-full bg-gray-200 dark:bg-[#4c566a] overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 dark:bg-[#5e81ac]"
                        style={{ width: `${Math.round(progressOf(latest) * 100)}%` }}
                      />
                    </div>
                  )}
                </button>
                {entry.volumes.some((v) => (v.vocab?.length ?? 0) > 0) && (
                  <button
                    type="button"
                    onClick={() => onShowWords(entry.title, entry.volumes)}
                    title="The vocabulary of the whole series, merged"
                    className="mt-1 block text-xs font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                  >
                    Series words →
                  </button>
                )}
                {entry.volumes.some((v) => (v.mined?.length ?? 0) > 0) && (
                  <button
                    type="button"
                    onClick={() => onReview(entry.title, entry.volumes)}
                    title="Go over what you carded from this series before the next volume"
                    className="mt-0.5 block text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    Review before the next volume →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [entry.key]: !open }))}
                  aria-expanded={open}
                  className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-xs text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  {open ? <ChevronDownIcon className="h-3.5 w-3.5" /> : <ChevronRightIcon className="h-3.5 w-3.5" />}
                  {open ? 'Hide volumes' : 'All volumes'}
                </button>
              </div>

              {open && (
                <div className="col-span-full rounded-lg bg-gray-50 dark:bg-[#2e3440] p-4">
                  <p className="mb-3 text-xs text-gray-500 dark:text-[#81a1c1]">
                    {entry.title} · {entry.volumes.length} volumes
                    {readyCount > 0 ? ` · ${readyCount} open in one click` : ''}
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                    {entry.volumes.map((v) => (
                      <VolumeCard
                        key={v.id}
                        volume={v}
                        ready={isReady(v.id)}
                        onOpen={onOpen}
                        onRemove={onRemove}
                        onRename={onRename}
                        onShowWords={onShowWords}
                        onReview={onReview}
                        known={coverage?.[v.id]}
                        state={state}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
