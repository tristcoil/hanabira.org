'use client';

import React, { useState, useEffect } from 'react';
import { CloudArrowUpIcon, CloudArrowDownIcon } from '@heroicons/react/24/solid';
import SrtParser from 'srt-parser-2';
import { getTokens, makeAuthenticatedRequest, pickBestToken, type Tokens } from '@/utils/api';
import { useParserStore } from '@/features/parser/store';
import { LANG_NAME, type StudyLang } from '@/lib/studyLang';
import type { SubLang } from '@/features/parser/types';

interface SubtitleUploaderProps {
  url?: string; // YouTube video URL (optional, falls back to store)
  targetLanguage?: StudyLang; // Target language for subtitle upload
}

interface ParsedSubtitle {
  id: string;
  startTime: string; // e.g., "00:00:00,100"
  startSeconds: number; // e.g., 0.1
  endTime: string; // e.g., "00:00:01,550"
  endSeconds: number; // e.g., 1.55
  text: string; // Subtitle text
}

interface TransformedSubtitle {
  text: string;
  duration: number;
  offset: number;
  lang: string; // 'en' or 'ja'
}

const SubtitleUploader: React.FC<SubtitleUploaderProps> = ({ url, targetLanguage = 'ja' }) => {
  const storeUrl = useParserStore((s) => s.inputUrl);
  const [currentUrl, setCurrentUrl] = useState<string>(url ?? storeUrl ?? '');
  const [tokens, setTokens] = useState<Tokens>({ idToken: '', accessToken: '' });
  const [toastMsg, setToastMsg] = useState<string>('');
  const [toastType, setToastType] = useState<'success' | 'error' | ''>('');
  const [showToast, setShowToast] = useState<boolean>(false);
  const toastTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    setCurrentUrl(url ?? storeUrl ?? '');
  }, [url, storeUrl]);

  useEffect(() => {
    // Fetch tokens so we can call /f-api endpoints with Authorization
    getTokens(setTokens).catch((e) => console.warn('Failed to load tokens for uploader:', e));
  }, []);

  // Convert SRT time format HH:MM:SS,mmm to seconds as float
  const timeToSeconds = (timeStr: string): number => {
    // Expected formats like 00:01:23,456
    const match = timeStr.match(/^(\d{2}):(\d{2}):(\d{2}),(\d{1,3})$/);
    if (!match) return 0;
    const [_, hh, mm, ss, ms] = match;
    const hours = parseInt(hh, 10) || 0;
    const minutes = parseInt(mm, 10) || 0;
    const seconds = parseInt(ss, 10) || 0;
    const millis = parseInt(ms.padEnd(3, '0'), 10) || 0;
    return hours * 3600 + minutes * 60 + seconds + millis / 1000;
  };

  const transformSubtitles = (parsedSubtitles: ParsedSubtitle[], lang: string): TransformedSubtitle[] => {
    return parsedSubtitles.map((subtitle) => ({
      text: subtitle.text,
      duration: parseFloat((subtitle.endSeconds - subtitle.startSeconds).toFixed(2)),
      offset: parseFloat(subtitle.startSeconds.toFixed(2)),
      lang: lang,
    }));
  };

  const handleSubtitleUpload = async (event: React.ChangeEvent<HTMLInputElement>, lang: SubLang) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();

      reader.onload = async (e: ProgressEvent<FileReader>) => {
        const result = e.target?.result;
        if (typeof result === 'string') {
          try {
            const parser = new SrtParser();
            const parsedSubtitles: ParsedSubtitle[] = parser.fromSrt(result).map((subtitle) => ({
              ...subtitle,
              startSeconds: timeToSeconds(subtitle.startTime),
              endSeconds: timeToSeconds(subtitle.endTime),
            }));

            const transformedSubtitles = transformSubtitles(parsedSubtitles, lang);

            // Own cache key: `${url}_${lang}` holds YouTube's track, and an
            // upload used to overwrite it, leaving no way back.
            const storageKey = `${currentUrl}_${lang}_uploaded`;
            localStorage.setItem(storageKey, JSON.stringify(transformedSubtitles));

            // Register as a track and switch to it, so the UI reflects the new
            // subtitles without a reload and the other sources stay selectable.
            const store = useParserStore.getState();
            store.registerSubtitleTrack(lang, {
              id: 'uploaded',
              lines: transformedSubtitles as any,
            });
            store.selectSubtitleTrack(currentUrl, lang, 'uploaded');

            // Also send raw SRT to backend to persist on disk (authenticated)
            try {
              const authToken = pickBestToken(tokens) || tokens.idToken;
              if (authToken) {
                await makeAuthenticatedRequest('POST', '/f-api/v1/upload-subtitles', authToken, {
                  videoUrl: currentUrl,
                  lang,
                  srtContent: result,
                });
              } else {
                console.warn('No auth token available, skipping server upload');
              }
            } catch (err) {
              console.warn('Error uploading subtitles to server:', err);
            }

            // Transient toast instead of alert
            const langName = lang === 'en' ? 'English' : LANG_NAME[lang];
            const msg = `${langName} subtitles uploaded and saved locally!`;
            if (toastTimerRef.current) {
              window.clearTimeout(toastTimerRef.current);
            }
            setToastType('success');
            setToastMsg(msg);
            setShowToast(true);
            toastTimerRef.current = window.setTimeout(() => {
              setShowToast(false);
              setToastMsg('');
              setToastType('');
              toastTimerRef.current = null;
            }, 2000);
          } catch (error) {
            const langName = lang === 'en' ? 'English' : LANG_NAME[lang];
            console.error(`Error parsing ${langName} subtitles:`, error);
            alert(`Failed to parse the ${langName} subtitle file. Please ensure it is a valid .srt file.`);
          }
        } else {
          console.error('File result is not a string.');
          alert('Unexpected file format. Please upload a valid .srt file.');
        }
      };

      reader.onerror = () => {
        console.error('Error reading the subtitle file.');
        alert('An error occurred while reading the subtitle file. Please try again.');
      };

      reader.readAsText(file);
    }
  };

  const generateDownloadUrl = (): string => {
    if (!currentUrl) {
      alert('No YouTube URL provided.');
      return '#';
    }
    const encodedUrl = encodeURIComponent(currentUrl);
    return `https://www.downloadyoutubesubtitles.com/?u=${encodedUrl}`;
  };

  const handleDownloadClick = () => {
    if (!currentUrl) {
      alert('No YouTube URL provided. Please provide a URL to download subtitles.');
      return;
    }
    const downloadUrl = generateDownloadUrl();
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="w-full relative">
      {/* Toast notification */}
      {showToast && (
        <div
          className={`absolute -top-8 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 rounded-full text-xs font-medium shadow-lg border backdrop-blur-sm whitespace-nowrap ${
            toastType === 'success'
              ? 'bg-emerald-50/90 text-emerald-700 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700/50'
              : toastType === 'error'
              ? 'bg-red-50/90 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700/50'
              : 'bg-gray-50/90 text-gray-700 border-gray-200 dark:bg-[var(--nord2)]/90 dark:text-[var(--nord6)] dark:border-[var(--nord3)]'
          }`}
          role="status"
          aria-live="polite"
        >
          {toastType === 'success' && <span className="mr-1">✓</span>}
          {toastType === 'error' && <span className="mr-1">✕</span>}
          {toastMsg}
        </div>
      )}

      {/* Single row: Upload JP/KR | Upload EN | Download - wraps on phones
          (Download drops to its own right-aligned line) instead of overflowing. */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white rounded-lg border border-gray-100 dark:bg-[var(--nord1)] dark:border-[var(--nord3)]">
        {/* Target Language Upload */}
        <label
          htmlFor="upload-target-subtitle"
          className="group flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium cursor-pointer transition-all duration-150
            text-gray-500 hover:text-gray-800 hover:bg-gray-50
            dark:text-[var(--nord4)] dark:hover:text-[var(--nord6)] dark:hover:bg-[var(--nord2)]"
        >
          <CloudArrowUpIcon className="h-4 w-4 text-gray-400 group-hover:text-indigo-500 dark:text-[var(--nord4)] dark:group-hover:text-[#88c0d0] transition-colors" />
          <span className="whitespace-nowrap">{LANG_NAME[targetLanguage]} .srt</span>
          <input
            id="upload-target-subtitle"
            type="file"
            accept=".srt"
            className="hidden"
            onChange={(e) => handleSubtitleUpload(e, targetLanguage)}
          />
        </label>

        <div className="h-5 w-px bg-gray-200 dark:bg-[var(--nord3)] flex-shrink-0" />

        {/* English Upload */}
        <label
          htmlFor="upload-english-subtitle"
          className="group flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium cursor-pointer transition-all duration-150
            text-gray-500 hover:text-gray-800 hover:bg-gray-50
            dark:text-[var(--nord4)] dark:hover:text-[var(--nord6)] dark:hover:bg-[var(--nord2)]"
        >
          <CloudArrowUpIcon className="h-4 w-4 text-gray-400 group-hover:text-indigo-500 dark:text-[var(--nord4)] dark:group-hover:text-[#88c0d0] transition-colors" />
          <span className="whitespace-nowrap">English .srt</span>
          <input
            id="upload-english-subtitle"
            type="file"
            accept=".srt"
            className="hidden"
            onChange={(e) => handleSubtitleUpload(e, 'en')}
          />
        </label>

        <div className="hidden sm:block h-5 w-px bg-gray-200 dark:bg-[var(--nord3)] flex-shrink-0" />

        {/* Download */}
        <button
          onClick={handleDownloadClick}
          className="ml-auto sm:ml-0 flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-all duration-150
            bg-indigo-500 text-white hover:bg-indigo-600 active:bg-indigo-700
            focus:outline-none focus:ring-2 focus:ring-indigo-400/50 focus:ring-offset-1 dark:focus:ring-offset-[var(--nord1)]"
          aria-label="Download Subtitles"
        >
          <CloudArrowDownIcon className="h-4 w-4" />
          <span className="whitespace-nowrap">Download</span>
        </button>
      </div>
    </div>
  );
};

export default SubtitleUploader;
