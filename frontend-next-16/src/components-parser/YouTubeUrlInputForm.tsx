'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useParserStore } from '@/features/parser/store';
import styles from './YouTubeUrlInputForm.module.css';
import { isYouTubeUrl as checkIsYouTubeUrl, extractYouTubeVideoId, normalizeYouTubeUrl } from '@/lib/youtube-utils';
import { useUser } from '@/lib/localUser';
import { getTokens, makeAuthenticatedRequest } from '@/utils/api';
import { BookmarkIcon } from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';

interface YouTubeUrlInputFormProps {
  inputUrl?: string;
  setInputUrl?: (url: string) => void;
  setFinalInputUrl?: (url: string) => void;
  /** Phone "Change video": focus the field and skip the preview card while it
      still shows the video that is already playing (the title row has it). */
  autoFocus?: boolean;
  hideCurrentPreview?: boolean;
}

interface VideoMetadata {
  title: string;
  thumbnail: string;
  author: string;
  author_url?: string;
  width?: number;
  height?: number;
  thumbnail_width?: number;
  thumbnail_height?: number;
  provider_name?: string;
  provider_url?: string;
  html?: string;
}

const YouTubeUrlInputForm: React.FC<YouTubeUrlInputFormProps> = ({ inputUrl, setInputUrl, setFinalInputUrl, autoFocus, hideCurrentPreview }) => {
  // Fallbacks to global store when props are not provided
  const storeInputUrl = useParserStore((s) => s.inputUrl);
  const storeSetInputUrl = useParserStore((s) => s.setYouTubeUrl);
  const storeSetFinalInputUrl = useParserStore((s) => s.setFinalInputUrl);
  const finalInputUrl = useParserStore((s) => s.finalInputUrl);
  const darkMode = useParserStore((s) => s.darkMode);
  const targetLanguage = useParserStore((s) => s.targetLanguage);
  const router = useRouter();
  const pathname = usePathname();
  const [urlError, setUrlError] = useState('');
  const effectiveInputUrl = inputUrl ?? storeInputUrl ?? '';
  const applySetInputUrl = setInputUrl ?? storeSetInputUrl;
  const applySetFinalInputUrl = setFinalInputUrl ?? storeSetFinalInputUrl;

  const { user } = useUser();
  const [tokens, setTokens] = useState<{ idToken: string; accessToken: string }>({ idToken: '', accessToken: '' });
  const [isSavingToLibrary, setIsSavingToLibrary] = useState(false);
  const [isVideoSavedToLibrary, setIsVideoSavedToLibrary] = useState(false);
  const [saveToLibraryMessage, setSaveToLibraryMessage] = useState('');
  
  const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(null);
  const [loadingMetadata, setLoadingMetadata] = useState(false);

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Check if video is already saved when URL + token are ready
  useEffect(() => {
    if (!tokens.idToken || !effectiveInputUrl || !checkIsYouTubeUrl(effectiveInputUrl)) {
      setIsVideoSavedToLibrary(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // Library codes: jp / ko / zh (same mapping as the player's Save)
        const langCode = targetLanguage === 'ja' ? 'jp' : targetLanguage;
        const videos = await makeAuthenticatedRequest('GET', `/f-api/v1/custom-videos?lang=${langCode}`, tokens.idToken);
        if (cancelled) return;
        const saved = Array.isArray(videos) && videos.some((v: any) => v.url === effectiveInputUrl);
        setIsVideoSavedToLibrary(saved);
      } catch {
        // silently ignore
      }
    })();
    return () => { cancelled = true; };
  }, [user, tokens.idToken, effectiveInputUrl, targetLanguage]);

  const handleSaveToLibrary = useCallback(async () => {
    if (!tokens.idToken || !videoMetadata) return;
    setIsSavingToLibrary(true);
    setSaveToLibraryMessage('');
    try {
      const langCode = targetLanguage === 'ja' ? 'jp' : targetLanguage;
      await makeAuthenticatedRequest('POST', '/f-api/v1/custom-videos', tokens.idToken, {
        url: effectiveInputUrl,
        customTitle: videoMetadata.title || 'Untitled Video',
        customDescription: videoMetadata.author || '',
        userId: user.sub,
        p_tag: 'youtube',
        s_tag: 'video',
        lang: langCode,
        categoryTags: [],
        progressTag: 'unknown',
      });
      setIsVideoSavedToLibrary(true);
      setSaveToLibraryMessage('Saved!');
      setTimeout(() => setSaveToLibraryMessage(''), 3000);
    } catch (err: any) {
      const msg = err?.response?.status === 409 ? 'Already in library' : 'Save failed';
      setSaveToLibraryMessage(msg);
      if (err?.response?.status === 409) setIsVideoSavedToLibrary(true);
      setTimeout(() => setSaveToLibraryMessage(''), 3000);
    } finally {
      setIsSavingToLibrary(false);
    }
  }, [user, tokens.idToken, effectiveInputUrl, videoMetadata, targetLanguage]);
  
  const handleInputChangeYT = (e: React.ChangeEvent<HTMLInputElement>) => {
    const trimmedInput = e.target.value.trim();
    applySetInputUrl(trimmedInput);
  };

  const handleSubmitYT = () => {
    const trimmedUrl = effectiveInputUrl.trim();
    if (isYouTubeUrl(trimmedUrl)) {
      setUrlError('');
      // Normalize mobile/short URLs to canonical format for consistent backend handling
      const normalized = normalizeYouTubeUrl(trimmedUrl);
      applySetInputUrl(normalized);
      applySetFinalInputUrl(normalized);
      // The address follows the video: a reload, a shared link and Back all
      // used to land on the previous video.
      if (pathname === '/text-parser') {
        router.push(
          `/text-parser?type=youtube&url=${encodeURIComponent(normalized)}&lang=${targetLanguage}`,
          { scroll: false },
        );
      }
    } else {
      setUrlError(trimmedUrl ? "That doesn't look like a YouTube link - paste a video's address." : 'Paste a YouTube video link first.');
    }
  };

  // Use shared YouTube URL utilities that handle all formats including:
  // - youtu.be/ID?si=xxx (mobile app share)
  // - youtube.com/shorts/ID (Shorts)
  // - youtube.com/live/ID (Live streams)
  // - music.youtube.com/watch?v=ID (YouTube Music)
  // - m.youtube.com/watch?v=ID (mobile browser)
  const isYouTubeUrl = (url: string): boolean => checkIsYouTubeUrl(url);
  const extractVideoId = (url: string): string | null => extractYouTubeVideoId(url);

  // Fetch video metadata using oEmbed API (no API key required)
  const fetchVideoMetadata = async (url: string) => {
    setLoadingMetadata(true);
    try {
      const videoId = extractVideoId(url);
      if (!videoId) {
        setLoadingMetadata(false);
        return;
      }

      // Use YouTube oEmbed API
      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
      const response = await fetch(oembedUrl);
      
      if (response.ok) {
        const data = await response.json();
        setVideoMetadata({
          title: data.title,
          thumbnail: data.thumbnail_url,
          author: data.author_name,
          author_url: data.author_url,
          width: data.width,
          height: data.height,
          thumbnail_width: data.thumbnail_width,
          thumbnail_height: data.thumbnail_height,
          provider_name: data.provider_name,
          provider_url: data.provider_url,
          html: data.html,
        });
      }
    } catch (error) {
      console.error('Error fetching video metadata:', error);
    } finally {
      setLoadingMetadata(false);
    }
  };

  // Fetch metadata when valid URL is detected
  useEffect(() => {
    if (effectiveInputUrl && isYouTubeUrl(effectiveInputUrl)) {
      const timeoutId = setTimeout(() => {
        fetchVideoMetadata(effectiveInputUrl);
      }, 500); // Debounce to avoid too many requests
      
      return () => clearTimeout(timeoutId);
    } else {
      setVideoMetadata(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveInputUrl]);
  


  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-center gap-4">
        <div className="max-w-lg w-full">
          <div className={`flex items-center border rounded ${darkMode ? 'bg-nord0 border-nord2 text-nord6' : 'bg-white border-gray-300 text-gray-800'}`}>
            <input
              type="text"
              className={`flex-1 px-3 py-2 rounded focus:outline-none ${darkMode ? `${styles.youtubeInput} bg-nord0 text-nord6 placeholder-nord4/60 focus:ring-2 focus:ring-[#88c0d0] caret-nord6` : 'bg-white text-gray-800 placeholder-gray-500 focus:ring-2 focus:ring-blue-400 caret-gray-800'}`}
              placeholder="Paste YouTube URL here..."
              value={effectiveInputUrl}
              onChange={(e) => { handleInputChangeYT(e); if (urlError) setUrlError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSubmitYT(); } }}
              aria-invalid={!!urlError}
              aria-describedby={urlError ? 'yt-url-error' : undefined}
              autoFocus={autoFocus}
              onFocus={autoFocus ? (e) => e.currentTarget.select() : undefined}
            />
          </div>
        </div>
        <button
          className={`px-4 py-2 rounded transition-colors ${darkMode ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]' : 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'}`}
          onClick={handleSubmitYT}
        >
          Go
        </button>
      </div>
      {urlError && (
        <p id="yt-url-error" role="alert" className="-mt-2 text-center text-sm text-red-600 dark:text-[#bf616a]">{urlError}</p>
      )}

      {/* Video Metadata Preview */}
      {loadingMetadata && (
        <div className={`flex justify-center items-center p-4 rounded-lg ${darkMode ? 'bg-nord1 border border-nord2' : 'bg-gray-50 border border-gray-200'}`}>
          <div className="flex items-center gap-2">
            <div className={`animate-spin rounded-full h-5 w-5 border-b-2 ${darkMode ? 'border-[#88c0d0]' : 'border-blue-600'}`}></div>
            <span className={`text-sm ${darkMode ? 'text-nord4' : 'text-gray-600'}`}>Loading video info...</span>
          </div>
        </div>
      )}

      {videoMetadata && !loadingMetadata && !(hideCurrentPreview && effectiveInputUrl === finalInputUrl) && (
        <div className={`flex flex-col gap-3 p-4 rounded-lg border transition-all ${
          darkMode 
            ? 'bg-nord1 border-nord2 hover:border-nord3' 
            : 'bg-white border-gray-200 hover:border-gray-300'
        }`}>
          {/* Main content: Thumbnail + Title/Author, save actions under the
              title - a third column squeezed the title to two characters and
              wrapped the channel one word per line on phones. */}
          <div className="flex items-start gap-3 sm:gap-4">
            {/* Thumbnail */}
            <div className="flex-shrink-0 relative w-24 sm:w-32">
              <Image 
                src={videoMetadata.thumbnail} 
                alt={videoMetadata.title}
                width={128}
                height={96}
                className="w-full h-auto object-cover rounded"
                unoptimized
              />
            </div>
            
            {/* Video Info */}
            <div className="flex-1 min-w-0">
              <h3 className={`font-medium text-sm line-clamp-2 mb-1 ${darkMode ? 'text-nord6' : 'text-gray-900'}`}>
                {videoMetadata.title}
              </h3>
              {videoMetadata.author_url ? (
                <a 
                  href={videoMetadata.author_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block truncate text-xs hover:underline ${darkMode ? 'text-[#88c0d0] hover:text-[#88c0d0]/80' : 'text-blue-600 hover:text-blue-700'}`}
                >
                  {videoMetadata.author}
                </a>
              ) : (
                <p className={`truncate text-xs ${darkMode ? 'text-nord4/60' : 'text-gray-500'}`}>
                  {videoMetadata.author}
                </p>
              )}

              {/* Save to Library */}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {isVideoSavedToLibrary ? (
                    <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      darkMode
                        ? 'bg-[#a3be8c]/10 border-[#a3be8c]/30 text-[#a3be8c]'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}>
                      <BookmarkSolidIcon className="w-3.5 h-3.5" />
                      <span>Saved to library</span>
                    </div>
                  ) : (
                    <button
                      onClick={handleSaveToLibrary}
                      disabled={isSavingToLibrary}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all active:scale-95 ${
                        isSavingToLibrary
                          ? (darkMode ? 'bg-[#434c5e] text-[#81a1c1] cursor-wait' : 'bg-gray-100 text-gray-400 cursor-wait')
                          : darkMode
                            ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'
                            : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                      }`}
                    >
                      {isSavingToLibrary ? (
                        <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                      ) : (
                        <BookmarkIcon className="w-3.5 h-3.5" />
                      )}
                      <span>{isSavingToLibrary ? 'Saving...' : 'Save to library'}</span>
                    </button>
                  )}
                  <Link
                    href="/my-podcasts"
                    className={`text-[10px] hover:underline ${
                      darkMode ? 'text-[#88c0d0]' : 'text-indigo-600 hover:text-indigo-700'
                    }`}
                  >
                    Go to my library →
                  </Link>
                </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
};

export default YouTubeUrlInputForm;
