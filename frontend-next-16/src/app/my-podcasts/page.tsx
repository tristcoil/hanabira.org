"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AdjustmentsHorizontalIcon,
  EllipsisHorizontalIcon,
  FilmIcon,
  FunnelIcon,
  LinkIcon,
  PencilSquareIcon,
  PlusIcon,
  QueueListIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { CheckCircleIcon, CheckIcon, ChevronDownIcon, PlayIcon } from "@heroicons/react/20/solid";
// Helper functions that call the backend
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
// Local user hook
import { useUser } from "@/lib/localUser";
import { useToast } from "@/components/ui/ToastProvider";
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import { getStudyLang } from "@/lib/studyLangPref";
import { parseStudyLang, type StudyLang } from "@/lib/studyLang";
import { useLibraryFit, type LibraryFit } from "@/features/knowledge/useLibraryFit";
import { useWatchedVideos } from "@/features/today/useWatchedVideos";

interface Playlist {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  videoIds: string[];
}

interface Video {
  id: string;
  url: string;
  title: string;
  description: string;
  thumbnail: string;
  internalLink: string;
  p_tag: string;
  s_tag: string;
  lang: string;
  categoryTags: string[];
  progressTag: string;
  starter: boolean; // one of the two sample videos a new library starts with
  playlists?: string[]; // Array of playlist IDs
}

interface NewVideo {
  url: string;
  customTitle: string;
  customDescription: string;
  userId: string;
  p_tag: string;
  s_tag: string;
  lang: string;
  categoryTags: string[];
  progressTag: string;
}

interface Tokens {
  idToken: string;
  accessToken: string;
}

interface VideoPreview {
  id: string;
  title: string;
  author: string;
  loaded: boolean;
}

const CATEGORIES = ["podcast", "tech", "education", "lifestyle", "music", "news", "interview", "drama", "anime", "documentary", "gaming", "vlog", "cooking", "sports", "comedy", "asmr", "martial arts", "real estate", "other"];
const CATEGORIES_AT_REST = 5;

const PROGRESS_TAGS = ["unknown", "learning", "known"] as const;
type ProgressTag = (typeof PROGRESS_TAGS)[number];

type FlagIcon = React.ComponentType<{ className?: string; size?: number }>;
// Stored video language codes ("jp", not "ja") and their flags.
const VIDEO_LANGS: { value: string; label: string; Flag: FlagIcon }[] = [
  { value: "jp", label: "Japanese", Flag: JapaneseFlagIcon },
];
const VIDEO_LANG_FOR: Record<StudyLang, string> = { ja: "jp", };
// Anything but an array (an error body, old storage) reads as no playlists.
const asPlaylists = (value: unknown): Playlist[] => Array.isArray(value) ? value : [];
const langMeta = (value: string) => VIDEO_LANGS.find((l) => l.value === value) ?? VIDEO_LANGS[0];
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Class tokens for the page's darkMode switch (light = Tailwind grays + indigo, dark = Nord).
const THEME = {
  light: {
    page: "bg-gray-50",
    card: "bg-white border border-gray-200",
    divider: "border-gray-100",
    title: "text-gray-900",
    body: "text-gray-700",
    muted: "text-gray-500",
    faint: "text-gray-400",
    accent: "text-indigo-600",
    field: "bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20",
    picker: "bg-white border-gray-300 hover:bg-gray-50 focus-within:border-indigo-500 focus-within:ring-indigo-500/20",
    chip: "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:text-gray-900",
    chipOn: "bg-indigo-50 border-indigo-300 text-indigo-700",
    badge: "bg-indigo-600 text-white",
    iconBtn: "text-gray-500 hover:text-gray-900 hover:bg-gray-100",
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 focus-visible:ring-indigo-500 disabled:bg-gray-100 disabled:text-gray-400",
    link: "text-indigo-600 hover:text-indigo-800",
    dangerText: "text-red-600",
    menu: "bg-white border border-gray-200",
    menuItem: "text-gray-700 hover:bg-gray-50",
    menuDanger: "text-red-600 hover:bg-red-50",
    skeleton: "bg-gray-100",
  },
  dark: {
    page: "bg-[#2e3440]",
    card: "bg-[#3b4252] border border-[#4c566a]",
    divider: "border-[#4c566a]",
    title: "text-[#eceff4]",
    body: "text-[#d8dee9]",
    muted: "text-[#81a1c1]",
    faint: "text-[#81a1c1]",
    accent: "text-[#88c0d0]",
    field: "bg-[#434c5e] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0] focus:ring-2 focus:ring-[#88c0d0]/20",
    picker: "bg-[#434c5e] border-[#4c566a] hover:bg-[#4c566a] focus-within:border-[#88c0d0] focus-within:ring-[#88c0d0]/20",
    chip: "bg-[#3b4252] border-[#4c566a] text-[#d8dee9] hover:border-[#5e81ac] hover:text-[#eceff4]",
    chipOn: "bg-[#5e81ac]/30 border-[#5e81ac] text-[#88c0d0]",
    badge: "bg-[#88c0d0] text-[#2e3440]",
    iconBtn: "text-[#81a1c1] hover:text-[#88c0d0] hover:bg-[#434c5e]",
    primary: "bg-[#5e81ac] text-white hover:bg-[#81a1c1] focus-visible:ring-[#88c0d0] disabled:bg-[#434c5e] disabled:text-[#81a1c1]",
    link: "text-[#88c0d0] hover:text-[#5e81ac]",
    dangerText: "text-[#bf616a]",
    menu: "bg-[#3b4252] border border-[#4c566a]",
    menuItem: "text-[#d8dee9] hover:bg-[#434c5e]",
    menuDanger: "text-[#bf616a] hover:bg-[#bf616a]/20",
    skeleton: "bg-[#434c5e]",
  },
} as const;

const PROGRESS_STYLE: Record<"light" | "dark", Record<ProgressTag, string>> = {
  light: {
    unknown: "text-gray-400 hover:text-gray-600 hover:bg-gray-100",
    learning: "bg-yellow-50 text-yellow-800 hover:bg-yellow-100",
    known: "bg-green-50 text-green-700 hover:bg-green-100",
  },
  dark: {
    unknown: "text-[#81a1c1] hover:text-[#88c0d0] hover:bg-[#434c5e]",
    learning: "bg-[#ebcb8b]/30 text-[#ebcb8b] hover:bg-[#ebcb8b]/40",
    known: "bg-[#a3be8c]/30 text-[#a3be8c] hover:bg-[#a3be8c]/40",
  },
};

const ProgressIcon = ({ tag }: { tag: string }) => {
  if (tag === "known") return <CheckCircleIcon className="w-4 h-4" aria-hidden="true" />;
  return (
    <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={tag === "learning" ? undefined : "2.6 2.1"} />
      {tag === "learning" && <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />}
    </svg>
  );
};

/** The video's own title and channel from YouTube oEmbed; blanks when unavailable. */
async function fetchVideoMeta(videoId: string): Promise<{ title: string; author: string }> {
  try {
    const watchUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
    const res = await fetch(`https://www.youtube.com/oembed?url=${watchUrl}&format=json`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { title: "", author: "" };
    const data = await res.json();
    return { title: data.title ?? "", author: data.author_name ?? "" };
  } catch {
    return { title: "", author: "" };
  }
}

const Home = () => {
  // Dark mode state
  const [darkMode, setDarkMode] = useState(false);
  const ui = darkMode ? THEME.dark : THEME.light;

  // Toast notifications
  const { showToast } = useToast();

  const [customVideos, setCustomVideos] = useState<Video[]>([]);
  const [videosLoaded, setVideosLoaded] = useState(false);
  const [newVideo, setNewVideo] = useState<NewVideo>({
    url: "",
    customTitle: "",
    customDescription: "",
    userId: "",
    p_tag: "youtube",
    s_tag: "video",
    lang: "jp",
    categoryTags: [],
    progressTag: "unknown",
  });
  const [tokens, setTokens] = useState<Tokens>({ idToken: "", accessToken: "" });
  const { user } = useUser();

  const [filterCategory, setFilterCategory] = useState<string>("");
  const [filterProgress, setFilterProgress] = useState<string>("");
  const [filterPlaylist, setFilterPlaylist] = useState<string>("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Playlist management state
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [showPlaylistModal, setShowPlaylistModal] = useState<boolean>(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState<string>("");
  const [newPlaylistDescription, setNewPlaylistDescription] = useState<string>("");
  const [showAddToPlaylist, setShowAddToPlaylist] = useState<string | null>(null);

  // Video editing state
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [showEditVideoModal, setShowEditVideoModal] = useState<boolean>(false);

  // Mobile categories expand state
  const [showAllCategories, setShowAllCategories] = useState<boolean>(false);

  // Add form: details and filters stay folded until asked for
  const [showDetails, setShowDetails] = useState<boolean>(false);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [adding, setAdding] = useState<boolean>(false);
  const [preview, setPreview] = useState<VideoPreview | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const VIDEOS_PER_PAGE = 24;
  const videoSectionRef = useRef<HTMLDivElement>(null);

  const urlVideoId = extractYouTubeVideoId(newVideo.url);

  // Dark mode sync from localStorage
  useEffect(() => {
    const syncDarkMode = () => {
      const savedMode = localStorage.getItem("darkMode");
      setDarkMode(savedMode === "true");
    };

    syncDarkMode();
    window.addEventListener("storage", syncDarkMode);
    const interval = setInterval(syncDarkMode, 500);

    return () => {
      window.removeEventListener("storage", syncDarkMode);
      clearInterval(interval);
    };
  }, []);

  // New videos default to the language the learner studies
  useEffect(() => {
    setNewVideo((prev) => ({ ...prev, lang: VIDEO_LANG_FOR[getStudyLang()] }));
  }, []);

  // Link preview: the thumbnail shows at once, the title follows from oEmbed
  useEffect(() => {
    if (!urlVideoId) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setPreview({ id: urlVideoId, title: "", author: "", loaded: false });
    fetchVideoMeta(urlVideoId).then((meta) => {
      if (!cancelled) setPreview({ id: urlVideoId, ...meta, loaded: true });
    });
    return () => {
      cancelled = true;
    };
  }, [urlVideoId]);

  // Load playlists from backend, fallback to localStorage
  useEffect(() => {
    if (tokens.idToken) {
      fetchPlaylists();
    } else {
      // Load from localStorage while waiting for auth
      const stored = localStorage.getItem('videoPlaylists');
      if (stored) {
        try {
          setPlaylists(asPlaylists(JSON.parse(stored)));
        } catch (e) {
          console.error('Error loading playlists from localStorage:', e);
        }
      }
    }
  }, [tokens.idToken]);

  // Fetch playlists from backend
  const fetchPlaylists = async () => {
    try {
      const data = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/playlists",
        tokens.idToken
      );
      setPlaylists(asPlaylists(data));
      // Also save to localStorage for offline access
      localStorage.setItem('videoPlaylists', JSON.stringify(data));
    } catch (err) {
      console.error("Error fetching playlists:", err);
      // Fallback to localStorage if backend fails
      const stored = localStorage.getItem('videoPlaylists');
      if (stored) {
        try {
          setPlaylists(asPlaylists(JSON.parse(stored)));
        } catch (e) {
          console.error('Error loading playlists from localStorage:', e);
        }
      }
    }
  };

  // Save playlists to localStorage for offline access
  useEffect(() => {
    if (playlists.length > 0 || localStorage.getItem('videoPlaylists')) {
      localStorage.setItem('videoPlaylists', JSON.stringify(playlists));
    }
  }, [playlists]);

  // 1) When the user is available, set userId & fetch tokens
  useEffect(() => {
    setNewVideo((prev) => ({ ...prev, userId: user.sub }));
    getTokens(setTokens);
  }, [user]);

  // 2) Once idToken is set, fetch videos
  useEffect(() => {
    if (tokens.idToken) fetchCustomVideos();
  }, [tokens.idToken]);

  // Reset to page 1 whenever a filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filterCategory, filterProgress, filterPlaylist]);

  const fetchCustomVideos = async () => {
    try {
      // The first read of a new library also adds its two sample videos (server-side, once).
      const data = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/custom-videos",
        tokens.idToken
      );
      setCustomVideos(data.map(getVideoData));
    } catch (err) {
      console.error("Error fetching custom videos:", err);
    } finally {
      setVideosLoaded(true);
    }
  };

  // Handle form field changes
  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target as HTMLInputElement;
    if (name === "categoryTags") {
      // checkbox for categoryTags
      const checked = (e.target as HTMLInputElement).checked;
      setNewVideo((prev) => ({
        ...prev,
        categoryTags: checked
          ? [...prev.categoryTags, value]
          : prev.categoryTags.filter((t) => t !== value),
      }));
    } else {
      // text, textarea, select
      setNewVideo((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const videoId = extractYouTubeVideoId(newVideo.url);
    if (!videoId || adding) return;
    if (customVideos.some((v) => extractYouTubeVideoId(v.url) === videoId)) {
      showToast({
        type: 'info',
        message: 'Already in your library',
        description: 'This video is saved already.',
        duration: 4000,
      });
      return;
    }
    setAdding(true);
    try {
      // A blank title or description falls back to the video's own title and channel
      const meta = preview?.id === videoId && preview.loaded ? preview : await fetchVideoMeta(videoId);
      const data = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/custom-videos",
        tokens.idToken,
        {
          ...newVideo,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          customTitle: newVideo.customTitle.trim() || meta.title,
          customDescription: newVideo.customDescription.trim() || meta.author,
        }
      );
      setCustomVideos((prev) => [getVideoData(data), ...prev]);
      // reset form fields (keep p_tag, s_tag, lang, userId)
      setNewVideo((prev) => ({
        ...prev,
        url: "",
        customTitle: "",
        customDescription: "",
        categoryTags: [],
        progressTag: "unknown",
      }));
      setShowDetails(false);
      // Show success toast
      showToast({
        type: 'success',
        message: 'Video added',
        description: 'It is at the top of your library.',
        duration: 2000,
      });
    } catch (err) {
      console.error("Error posting new video:", err);
      showToast({
        type: 'error',
        message: 'Failed to add video',
        description: 'Please check the URL and try again.',
        duration: 3000,
      });
    } finally {
      setAdding(false);
    }
  };

  // Delete video
  const handleDelete = async (id: string) => {
    // Show confirmation dialog
    setDeleteConfirmId(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmId) return;

    try {
      const res = await makeAuthenticatedRequest(
        "DELETE",
        `/f-api/v1/custom-videos/${deleteConfirmId}`,
        tokens.idToken
      );
      if (res.message === "Video deleted successfully") {
        fetchCustomVideos();
        setDeleteConfirmId(null);
      } else {
        throw new Error("Failed to delete video");
      }
    } catch (err) {
      console.error("Error deleting video:", err);
      setDeleteConfirmId(null);
    }
  };

  // Update tags on an existing video (optimistic: the card changes at once)
  const handleUpdateTags = async (
    id: string,
    categoryTags: string[],
    progressTag: string
  ) => {
    const before = customVideos;
    setCustomVideos((prev) =>
      prev.map((v) => v.id === id ? { ...v, categoryTags, progressTag } : v)
    );
    try {
      const payload = { categoryTags, progressTag };
      await makeAuthenticatedRequest(
        "PATCH",
        `/f-api/v1/custom-videos/${id}`,
        tokens.idToken,
        payload
      );
    } catch (err) {
      console.error("Error updating video tags:", err);
      setCustomVideos(before);
      showToast({
        type: 'error',
        message: 'Could not save progress',
        description: 'Please try again.',
        duration: 3000,
      });
    }
  };

  // Edit video metadata
  const handleEditVideo = async (updatedVideo: {
    id: string;
    url: string;
    customTitle: string;
    customDescription: string;
    lang: string;
    categoryTags: string[];
    progressTag: string;
  }) => {
    try {
      const data = await makeAuthenticatedRequest(
        "PATCH",
        `/f-api/v1/custom-videos/${updatedVideo.id}`,
        tokens.idToken,
        {
          url: updatedVideo.url,
          customTitle: updatedVideo.customTitle,
          customDescription: updatedVideo.customDescription,
          lang: updatedVideo.lang,
          categoryTags: updatedVideo.categoryTags,
          progressTag: updatedVideo.progressTag,
        }
      );
      setCustomVideos((prev) =>
        prev.map((v) => v.id === updatedVideo.id ? getVideoData(data) : v)
      );
      setShowEditVideoModal(false);
      setEditingVideo(null);
    } catch (err) {
      console.error("Error updating video:", err);
    }
  };

  const openEditVideoModal = (video: Video) => {
    setEditingVideo(video);
    setShowEditVideoModal(true);
  };

  // Playlist management functions
  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;

    const newPlaylist: Playlist = {
      id: Date.now().toString(),
      name: newPlaylistName.trim(),
      description: newPlaylistDescription.trim(),
      createdAt: Date.now(),
      videoIds: []
    };

    // Optimistically update UI
    setPlaylists([...playlists, newPlaylist]);
    setNewPlaylistName("");
    setNewPlaylistDescription("");
    setShowPlaylistModal(false);

    // Sync to backend
    try {
      await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/playlists",
        tokens.idToken,
        newPlaylist
      );
      // Refresh from backend to get server-assigned _id if needed
      fetchPlaylists();
    } catch (err) {
      console.error("Error creating playlist on backend:", err);
      // UI already updated, localStorage will persist it
    }
  };

  const handleUpdatePlaylist = async () => {
    if (!editingPlaylist || !newPlaylistName.trim()) return;

    const updatedPlaylists = playlists.map(p =>
      p.id === editingPlaylist.id
        ? { ...p, name: newPlaylistName.trim(), description: newPlaylistDescription.trim() }
        : p
    );

    // Optimistically update UI
    setPlaylists(updatedPlaylists);
    setEditingPlaylist(null);
    setNewPlaylistName("");
    setNewPlaylistDescription("");
    setShowPlaylistModal(false);

    // Sync to backend
    try {
      await makeAuthenticatedRequest(
        "PATCH",
        `/f-api/v1/playlists/${editingPlaylist.id}`,
        tokens.idToken,
        {
          name: newPlaylistName.trim(),
          description: newPlaylistDescription.trim()
        }
      );
    } catch (err) {
      console.error("Error updating playlist on backend:", err);
      // UI already updated, localStorage will persist it
    }
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    if (!confirm('Delete this playlist? Videos will not be deleted.')) return;

    // Optimistically update UI
    setPlaylists(playlists.filter(p => p.id !== playlistId));
    if (filterPlaylist === playlistId) setFilterPlaylist("");

    // Sync to backend
    try {
      await makeAuthenticatedRequest(
        "DELETE",
        `/f-api/v1/playlists/${playlistId}`,
        tokens.idToken
      );
    } catch (err) {
      console.error("Error deleting playlist on backend:", err);
      // UI already updated, localStorage will persist it
    }
  };

  const handleAddVideoToPlaylist = async (videoId: string, playlistId: string) => {
    const updatedPlaylists = playlists.map(p => {
      if (p.id === playlistId) {
        const videoIds = p.videoIds.includes(videoId)
          ? p.videoIds.filter(id => id !== videoId)
          : [...p.videoIds, videoId];
        return { ...p, videoIds };
      }
      return p;
    });

    // Optimistically update UI
    setPlaylists(updatedPlaylists);

    // Sync to backend
    try {
      const updatedPlaylist = updatedPlaylists.find(p => p.id === playlistId);
      if (updatedPlaylist) {
        await makeAuthenticatedRequest(
          "PATCH",
          `/f-api/v1/playlists/${playlistId}`,
          tokens.idToken,
          { videoIds: updatedPlaylist.videoIds }
        );
      }
    } catch (err) {
      console.error("Error updating playlist on backend:", err);
      // UI already updated, localStorage will persist it
    }
  };

  const openEditPlaylist = (playlist: Playlist) => {
    setEditingPlaylist(playlist);
    setNewPlaylistName(playlist.name);
    setNewPlaylistDescription(playlist.description || "");
    setShowPlaylistModal(true);
  };

  const openCreatePlaylist = () => {
    setEditingPlaylist(null);
    setNewPlaylistName("");
    setNewPlaylistDescription("");
    setShowPlaylistModal(true);
  };



  // Apply filters
  const filteredVideos = customVideos.filter((video) => {
    const byCat = !filterCategory || video.categoryTags.includes(filterCategory);
    const byProg = !filterProgress || video.progressTag === filterProgress;
    const byPlaylist = !filterPlaylist || playlists.find(p => p.id === filterPlaylist)?.videoIds.includes(video.id);
    // Korean and Chinese videos from the server build cannot be studied here
    const byLang = video.lang !== "ko" && video.lang !== "zh";
    return byCat && byProg && byPlaylist && byLang;
  });

  // Apply pagination
  const totalPages = Math.max(1, Math.ceil(filteredVideos.length / VIDEOS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedVideos = filteredVideos.slice(
    (safePage - 1) * VIDEOS_PER_PAGE,
    safePage * VIDEOS_PER_PAGE
  );

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    videoSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const activeFilterCount = [filterCategory, filterProgress].filter(Boolean).length;
  const activePlaylist = playlists.find((p) => p.id === filterPlaylist) ?? null;
  const isFiltered = activeFilterCount > 0 || Boolean(activePlaylist);
  const clearPanelFilters = () => {
    setFilterCategory("");
    setFilterProgress("");
  };
  const countLabel = !videosLoaded || customVideos.length === 0
    ? ""
    : isFiltered
      ? `${filteredVideos.length} of ${customVideos.length}`
      : `${customVideos.length} video${customVideos.length === 1 ? "" : "s"}`;
  const urlInvalid = newVideo.url.trim() !== "" && !urlVideoId;
  const deleteTarget = customVideos.find((v) => v.id === deleteConfirmId);
  const chip = "shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-xs font-medium whitespace-nowrap transition-colors";
  const smallChip = "inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-xs font-medium transition-colors";
  const filterPill = (label: React.ReactNode, onRemove: () => void, key: string) => (
    <span key={key} className={`inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full border text-xs font-medium ${ui.chipOn}`}>
      {label}
      <button type="button" onClick={onRemove} aria-label="Remove filter" className="p-0.5 rounded-full opacity-70 hover:opacity-100 transition-opacity">
        <XMarkIcon className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </span>
  );

  return (
    <div className={`min-h-screen ${ui.page}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        {/* Header: title + count; everything else is one step away */}
        <header className="flex items-end justify-between gap-3 mb-4 sm:mb-6">
          <div className="min-w-0">
            <h1 className={`flex items-center gap-2 text-xl sm:text-2xl font-bold ${ui.title}`}>
              <FilmIcon className={`w-6 h-6 shrink-0 ${ui.accent}`} aria-hidden="true" />
              My Video Library
            </h1>
            <p className={`hidden sm:block mt-1 text-sm ${ui.muted}`}>
              Your immersion videos. Open one to watch it with interactive subtitles.
            </p>
          </div>
          {countLabel && <span className={`shrink-0 pb-0.5 text-xs tabular-nums ${ui.muted}`}>{countLabel}</span>}
        </header>

        {/* Add a video: one row at rest; preview and details appear once a link is in */}
        <form onSubmit={handleSubmit} className={`rounded-xl shadow-sm p-2 sm:p-3 mb-4 sm:mb-6 ${ui.card}`}>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <LinkIcon className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${ui.faint}`} aria-hidden="true" />
              <input
                type="text"
                inputMode="url"
                name="url"
                autoComplete="off"
                spellCheck={false}
                value={newVideo.url}
                onChange={handleInputChange}
                placeholder="Paste a YouTube link"
                aria-label="YouTube link"
                aria-invalid={urlInvalid}
                className={`w-full h-10 pl-9 pr-3 rounded-lg border text-sm transition-colors focus:outline-none ${ui.field}`}
              />
            </div>
            <LanguagePicker
              value={newVideo.lang}
              onChange={(lang) => setNewVideo((prev) => ({ ...prev, lang }))}
              darkMode={darkMode}
            />
            <button
              type="submit"
              disabled={!urlVideoId || adding}
              aria-label="Add video"
              title={urlVideoId ? "Add to your library" : "Paste a YouTube link first"}
              className={`shrink-0 inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-4 rounded-lg text-sm font-medium shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:shadow-none disabled:cursor-not-allowed ${ui.primary}`}
            >
              <PlusIcon className="w-5 h-5" aria-hidden="true" />
              <span className="hidden sm:inline">{adding ? "Adding…" : "Add"}</span>
            </button>
          </div>

          {urlInvalid && (
            <p className={`mt-2 px-1 text-xs ${ui.dangerText}`}>That doesn&apos;t look like a YouTube link.</p>
          )}

          {preview && (
            <div className="mt-2 flex items-center gap-3 px-1">
              <img
                src={`https://img.youtube.com/vi/${preview.id}/mqdefault.jpg`}
                alt=""
                className={`w-16 h-9 shrink-0 rounded object-cover ${ui.skeleton}`}
              />
              <div className="min-w-0 flex-1">
                <p className={`text-sm truncate ${newVideo.customTitle.trim() || preview.title ? ui.title : ui.muted}`}>
                  {newVideo.customTitle.trim() || preview.title || (preview.loaded ? "Untitled video" : "Loading title…")}
                </p>
                {(newVideo.customDescription.trim() || preview.author) && (
                  <p className={`text-xs truncate ${ui.muted}`}>{newVideo.customDescription.trim() || preview.author}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowDetails((open) => !open)}
                aria-expanded={showDetails}
                className={`shrink-0 inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium transition-colors ${ui.iconBtn}`}
              >
                <AdjustmentsHorizontalIcon className="w-4 h-4" aria-hidden="true" />
                Details
              </button>
            </div>
          )}

          {preview && showDetails && (
            <div className={`mt-3 pt-3 px-1 border-t space-y-3 ${ui.divider}`}>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  name="customTitle"
                  value={newVideo.customTitle}
                  onChange={handleInputChange}
                  placeholder={preview.title || "Title"}
                  aria-label="Title"
                  className={`w-full h-9 px-3 rounded-lg border text-sm transition-colors focus:outline-none ${ui.field}`}
                />
                <input
                  type="text"
                  name="customDescription"
                  value={newVideo.customDescription}
                  onChange={handleInputChange}
                  placeholder={preview.author || "Description"}
                  aria-label="Description"
                  className={`w-full h-9 px-3 rounded-lg border text-sm transition-colors focus:outline-none ${ui.field}`}
                />
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categories">
                {CATEGORIES.slice(0, showAllCategories ? undefined : CATEGORIES_AT_REST).map((cat) => (
                  <label
                    key={cat}
                    className={`${smallChip} cursor-pointer ${newVideo.categoryTags.includes(cat) ? ui.chipOn : ui.chip}`}
                  >
                    <input
                      type="checkbox"
                      name="categoryTags"
                      value={cat}
                      checked={newVideo.categoryTags.includes(cat)}
                      onChange={handleInputChange}
                      className="sr-only"
                    />
                    <span className="capitalize">{cat}</span>
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => setShowAllCategories((open) => !open)}
                  className={`${smallChip} border-transparent ${ui.link}`}
                >
                  {showAllCategories ? "Fewer" : `+${CATEGORIES.length - CATEGORIES_AT_REST} more`}
                </button>
              </div>
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Progress">
                {PROGRESS_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    role="radio"
                    aria-checked={newVideo.progressTag === tag}
                    onClick={() => setNewVideo((prev) => ({ ...prev, progressTag: tag }))}
                    className={`${smallChip} ${newVideo.progressTag === tag ? ui.chipOn : ui.chip}`}
                  >
                    <ProgressIcon tag={tag} />
                    {capitalize(tag)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {/* Playlists as one chip row (tap to view, + to create) and a filter toggle */}
        <div className="flex items-center gap-2 mb-3">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 pr-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,#000_calc(100%_-_24px),transparent)]">
            <button
              type="button"
              onClick={() => setFilterPlaylist("")}
              aria-pressed={!activePlaylist}
              className={`${chip} ${!activePlaylist ? ui.chipOn : ui.chip}`}
            >
              All videos
            </button>
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() => setFilterPlaylist(filterPlaylist === playlist.id ? "" : playlist.id)}
                aria-pressed={filterPlaylist === playlist.id}
                className={`${chip} ${filterPlaylist === playlist.id ? ui.chipOn : ui.chip}`}
              >
                <QueueListIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="max-w-[10rem] truncate">{playlist.name}</span>
                <span className="opacity-60 tabular-nums">{playlist.videoIds.length}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={openCreatePlaylist}
              aria-label="New playlist"
              title="New playlist"
              className={`${chip} border-dashed ${ui.chip}`}
            >
              <PlusIcon className="w-3.5 h-3.5" aria-hidden="true" />
              {playlists.length === 0 && "Playlist"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((open) => !open)}
            aria-expanded={showFilters}
            aria-label="Filters"
            title="Filters"
            className={`relative shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors ${showFilters || activeFilterCount ? ui.chipOn : ui.chip}`}
          >
            <FunnelIcon className="w-4 h-4" aria-hidden="true" />
            {activeFilterCount > 0 && (
              <span className={`absolute -top-1 -right-1 min-w-[1rem] h-4 px-1 rounded-full text-[10px] font-semibold leading-4 text-center ${ui.badge}`}>
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {activePlaylist && (
          <div className={`flex items-center gap-3 mb-3 px-1 text-xs ${ui.muted}`}>
            <span className="min-w-0 flex-1 truncate">
              {activePlaylist.description || `${activePlaylist.videoIds.length} video${activePlaylist.videoIds.length === 1 ? "" : "s"}`}
            </span>
            <button type="button" onClick={() => openEditPlaylist(activePlaylist)} className={`shrink-0 font-medium transition-colors ${ui.link}`}>
              Edit
            </button>
            <button type="button" onClick={() => handleDeletePlaylist(activePlaylist.id)} className={`shrink-0 font-medium hover:underline ${ui.dangerText}`}>
              Delete
            </button>
          </div>
        )}

        {showFilters && (
          <div className={`rounded-xl p-3 mb-3 space-y-2.5 ${ui.card}`}>
            <div className="flex items-start gap-2">
              <span className={`w-16 shrink-0 pt-1.5 text-xs ${ui.muted}`}>Progress</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setFilterProgress("")} aria-pressed={!filterProgress} className={`${smallChip} ${!filterProgress ? ui.chipOn : ui.chip}`}>
                  All
                </button>
                {PROGRESS_TAGS.map((tag) => (
                  <button key={tag} type="button" onClick={() => setFilterProgress(tag)} aria-pressed={filterProgress === tag} className={`${smallChip} ${filterProgress === tag ? ui.chipOn : ui.chip}`}>
                    <ProgressIcon tag={tag} />
                    {capitalize(tag)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`w-16 shrink-0 text-xs ${ui.muted}`}>Category</span>
              <select
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className={`h-8 px-2 rounded-lg border text-xs transition-colors focus:outline-none ${ui.field}`}
              >
                <option value="">All categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{capitalize(cat)}</option>
                ))}
              </select>
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearPanelFilters} className={`ml-auto text-xs font-medium transition-colors ${ui.link}`}>
                  Clear all
                </button>
              )}
            </div>
          </div>
        )}

        {!showFilters && activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {filterProgress && filterPill(capitalize(filterProgress), () => setFilterProgress(""), "progress")}
            {filterCategory && filterPill(<span className="capitalize">{filterCategory}</span>, () => setFilterCategory(""), "category")}
            <button type="button" onClick={clearPanelFilters} className={`ml-1 text-xs font-medium transition-colors ${ui.link}`}>
              Clear all
            </button>
          </div>
        )}

        {/* Video Grid */}
        <div ref={videoSectionRef} style={{ scrollMarginTop: "calc(var(--mobile-topbar-height, 0px) + 16px)" }}>
          {!videosLoaded ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4" aria-hidden="true">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className={`rounded-xl overflow-hidden ${ui.card}`}>
                  <div className={`aspect-video ${ui.skeleton}`} />
                  <div className="p-3 space-y-2">
                    <div className={`h-3 rounded ${ui.skeleton}`} />
                    <div className={`h-3 w-2/3 rounded ${ui.skeleton}`} />
                  </div>
                </div>
              ))}
            </div>
          ) : customVideos.length === 0 ? (
            <div className={`rounded-xl px-6 py-12 text-center ${ui.card}`}>
              <FilmIcon className={`w-10 h-10 mx-auto mb-3 ${ui.faint}`} aria-hidden="true" />
              <p className={`text-sm font-medium ${ui.body}`}>Your library is empty</p>
              <p className={`mt-1 text-sm ${ui.muted}`}>Paste a YouTube link above to save your first video.</p>
            </div>
          ) : filteredVideos.length === 0 ? (
            <div className={`rounded-xl px-6 py-10 text-center ${ui.card}`}>
              <p className={`text-sm italic ${ui.muted}`}>No videos match these filters.</p>
              <button
                type="button"
                onClick={() => {
                  clearPanelFilters();
                  setFilterPlaylist("");
                }}
                className={`mt-2 text-sm font-medium transition-colors ${ui.link}`}
              >
                Show all videos
              </button>
            </div>
          ) : (
            <VideoGrid
              videos={paginatedVideos}
              darkMode={darkMode}
              onDelete={handleDelete}
              onSetProgress={(video, progressTag) => handleUpdateTags(video.id, video.categoryTags, progressTag)}
              onAddToPlaylist={(videoId) => setShowAddToPlaylist(videoId)}
              onEdit={openEditVideoModal}
            />
          )}
        </div>

        {/* Pagination */}
        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          onPageChange={handlePageChange}
          darkMode={darkMode}
        />
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className={`rounded-xl shadow-2xl p-6 max-w-md w-full mx-4 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white'}`}>
            <div className="text-center mb-6">
              <svg className={`w-12 h-12 mx-auto mb-4 ${darkMode ? 'text-[#bf616a]' : 'text-red-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              <h3 className={`text-xl font-bold mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                {deleteTarget?.starter ? 'Remove sample video?' : 'Remove video?'}
              </h3>
              <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                {deleteTarget?.starter
                  ? 'Sample videos are not added back once removed.'
                  : 'It will be removed from your library. This cannot be undone.'}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  darkMode
                    ? 'bg-[#4c566a] text-[#eceff4] hover:bg-[#434c5e]'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  darkMode
                    ? 'bg-[#bf616a] text-white hover:bg-[#bf616a]/90'
                    : 'bg-red-500 text-white hover:bg-red-600'
                }`}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Playlist Modal */}
      {showPlaylistModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className={`rounded-xl shadow-2xl p-6 max-w-md w-full mx-4 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white'}`}>
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-4">
                <svg className={`w-6 h-6 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                <h3 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                  {editingPlaylist ? 'Edit Playlist' : 'Create New Playlist'}
                </h3>
              </div>
              <div className="space-y-4">
                <div>
                  <label className={`block text-sm font-medium mb-1 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                    Playlist Name *
                  </label>
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="e.g., Studying Now, Watch Later"
                    className={`w-full px-3 py-2 rounded-lg border transition-colors ${
                      darkMode 
                        ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#616e88] focus:border-[#88c0d0] focus:ring-2 focus:ring-[#88c0d0]/20' 
                        : 'bg-white border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-sm font-medium mb-1 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                    Description (optional)
                  </label>
                  <textarea
                    value={newPlaylistDescription}
                    onChange={(e) => setNewPlaylistDescription(e.target.value)}
                    placeholder="Add a description..."
                    rows={3}
                    className={`w-full px-3 py-2 rounded-lg border transition-colors resize-none ${
                      darkMode 
                        ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#616e88] focus:border-[#88c0d0] focus:ring-2 focus:ring-[#88c0d0]/20' 
                        : 'bg-white border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
                    }`}
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowPlaylistModal(false);
                  setEditingPlaylist(null);
                  setNewPlaylistName("");
                  setNewPlaylistDescription("");
                }}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  darkMode
                    ? 'bg-[#4c566a] text-[#eceff4] hover:bg-[#434c5e]'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={editingPlaylist ? handleUpdatePlaylist : handleCreatePlaylist}
                disabled={!newPlaylistName.trim()}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  !newPlaylistName.trim()
                    ? darkMode
                      ? 'bg-[#4c566a] text-[#616e88] cursor-not-allowed'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : darkMode
                      ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'
                      : 'bg-blue-500 text-white hover:bg-blue-600'
                }`}
              >
                {editingPlaylist ? 'Update' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add to Playlist Modal */}
      {showAddToPlaylist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className={`rounded-xl shadow-2xl p-6 max-w-md w-full mx-4 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white'}`}>
            <div className="mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <svg className={`w-6 h-6 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  <h3 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                    Add to Playlist
                  </h3>
                </div>
                <button
                  onClick={() => setShowAddToPlaylist(null)}
                  className={`p-1 rounded hover:bg-opacity-10 ${darkMode ? 'hover:bg-white text-[#d8dee9]' : 'hover:bg-black text-gray-600'}`}
                  aria-label="Close modal"
                  title="Close"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {playlists.length === 0 ? (
                <div className="text-center py-8">
                  <svg className={`w-12 h-12 mx-auto mb-3 ${darkMode ? 'text-[#4c566a]' : 'text-gray-300'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                  <p className={`text-sm mb-4 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                    No playlists yet. Create one to get started!
                  </p>
                  <button
                    onClick={() => {
                      setShowAddToPlaylist(null);
                      openCreatePlaylist();
                    }}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      darkMode
                        ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'
                        : 'bg-blue-500 text-white hover:bg-blue-600'
                    }`}
                  >
                    Create Playlist
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {playlists.map((playlist) => {
                    const isInPlaylist = playlist.videoIds.includes(showAddToPlaylist);
                    return (
                      <button
                        key={playlist.id}
                        onClick={() => handleAddVideoToPlaylist(showAddToPlaylist, playlist.id)}
                        className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
                          isInPlaylist
                            ? darkMode
                              ? 'bg-[#5e81ac]/30 border-[#5e81ac] hover:bg-[#5e81ac]/40'
                              : 'bg-blue-50 border-blue-400 hover:bg-blue-100'
                            : darkMode
                              ? 'bg-[#2e3440] border-[#4c566a] hover:border-[#5e81ac]'
                              : 'bg-white border-gray-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                                isInPlaylist
                                  ? darkMode
                                    ? 'bg-[#88c0d0] border-[#88c0d0]'
                                    : 'bg-blue-500 border-blue-500'
                                  : darkMode
                                    ? 'border-[#4c566a]'
                                    : 'border-gray-300'
                              }`}>
                                {isInPlaylist && (
                                  <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                  </svg>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <h4 className={`text-sm font-semibold truncate ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                                  {playlist.name}
                                </h4>
                                {playlist.description && (
                                  <p className={`text-xs truncate ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                                    {playlist.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className={`text-xs ml-2 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                            {playlist.videoIds.length}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Video Modal */}
      {showEditVideoModal && editingVideo && (
        <EditVideoModal
          darkMode={darkMode}
          video={editingVideo}
          onSave={handleEditVideo}
          onClose={() => {
            setShowEditVideoModal(false);
            setEditingVideo(null);
          }}
        />
      )}
    </div>
  );
};

export default Home;

// Helpers

const getVideoData = (video: any): Video => {
  const vid = extractYouTubeVideoId(video.url || "") ?? "";
  // Map 'jp' to 'ja' for URL compatibility, default to 'ja' for Japanese
  const langCode = 'ja';
  return {
    id: video._id || vid,
    url: video.url || "",
    title: video.customTitle || "Untitled Video",
    description: video.customDescription || "",
    thumbnail: `https://img.youtube.com/vi/${vid}/hqdefault.jpg`,
    internalLink: `/text-parser?type=youtube&url=https://www.youtube.com/watch?v=${vid}&lang=${langCode}`,
    p_tag: video.p_tag ?? "",
    s_tag: video.s_tag ?? "",
    lang: video.lang ?? "",
    categoryTags: video.categoryTags ?? [],
    progressTag: video.progressTag ?? "unknown",
    starter: Boolean(video.starter),
  };
};

// ============ Language picker ============

/** A flag button over a native select: compact on phones, the OS picker on tap. */
const LanguagePicker: React.FC<{ value: string; onChange: (lang: string) => void; darkMode: boolean }> = ({
  value,
  onChange,
  darkMode,
}) => {
  const ui = darkMode ? THEME.dark : THEME.light;
  const { Flag, label } = langMeta(value);
  return (
    <label
      title={`Video language: ${label}`}
      className={`relative shrink-0 inline-flex items-center justify-center gap-0.5 h-10 pl-2.5 pr-1.5 rounded-lg border cursor-pointer transition-colors focus-within:ring-2 ${ui.picker}`}
    >
      <Flag size={20} />
      <ChevronDownIcon className={`w-4 h-4 ${ui.faint}`} aria-hidden="true" />
      <select
        aria-label="Video language"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {VIDEO_LANGS.map((lang) => (
          <option key={lang.value} value={lang.value}>{lang.label}</option>
        ))}
      </select>
    </label>
  );
};

// ============ Video grid ============

/**
 * "92% known · +3% warming" with a quiet check when watched - one muted line,
 * height reserved. A video the server has no word list for (most videos a
 * learner adds themselves) is scored once its card scrolls into view.
 */
function FitLine({
  ytId,
  fit,
  watched,
  scorable,
  scoreInView,
  className,
}: {
  ytId: string;
  fit: LibraryFit | undefined;
  watched: boolean;
  scorable: boolean;
  scoreInView: (id: string) => void;
  className: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const canScore = scorable && !!ytId;
  useEffect(() => {
    const el = ref.current;
    if (!canScore || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        scoreInView(ytId);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [canScore, ytId, scoreInView]);
  return (
    <p ref={ref} className={`mt-0.5 min-h-[1rem] flex items-center gap-1 text-xs tabular-nums ${className}`}>
      {watched && <CheckIcon className="w-3 h-3 shrink-0" aria-label="Watched" />}
      {fit && (
        <span title={`${fit.pct}% of this video's words are known to you`}>
          {fit.pct}% known{fit.seenPct >= 1 ? ` · +${fit.seenPct}% warming` : ""}
        </span>
      )}
    </p>
  );
}

type VideoGridProps = {
  videos: Video[];
  darkMode: boolean;
  onDelete: (id: string) => void;
  onSetProgress: (video: Video, progressTag: string) => void;
  onAddToPlaylist: (videoId: string) => void;
  onEdit: (video: Video) => void;
};

const VideoGrid: React.FC<VideoGridProps> = ({
  videos,
  darkMode,
  onDelete,
  onSetProgress,
  onAddToPlaylist,
  onEdit,
}) => {
  const ui = darkMode ? THEME.dark : THEME.light;
  const progressStyle = darkMode ? PROGRESS_STYLE.dark : PROGRESS_STYLE.light;
  const [menuFor, setMenuFor] = useState<string | null>(null);

  // Personal fit for the cards on this page: one batched request per
  // language, plus
  // the watched state from the account's history. The page is sign-in only.
  const idsByLang = useMemo(() => {
    const out: Record<StudyLang, string[]> = { ja: [], };
    for (const v of videos) {
      const yt = extractYouTubeVideoId(v.url);
      if (yt) out[parseStudyLang(v.lang) ?? "ja"].push(yt);
    }
    return out;
  }, [videos]);
  const fitByLang: Record<StudyLang, ReturnType<typeof useLibraryFit>> = {
    ja: useLibraryFit(idsByLang.ja, "ja"),
  };
  const watched = useWatchedVideos();

  // One card menu open at a time; a tap elsewhere or Escape closes it
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: Event) => {
      const outside = e instanceof KeyboardEvent
        ? e.key === "Escape"
        : !(e.target as Element | null)?.closest?.("[data-card-menu]");
      if (outside) setMenuFor(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuFor]);

  const menuItem = "w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors";

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
      {videos.map((video) => {
        const { Flag, label: langLabel } = langMeta(video.lang);
        const progress: ProgressTag = (PROGRESS_TAGS as readonly string[]).includes(video.progressTag)
          ? (video.progressTag as ProgressTag)
          : "unknown";
        const next = PROGRESS_TAGS[(PROGRESS_TAGS.indexOf(progress) + 1) % PROGRESS_TAGS.length];
        const menuOpen = menuFor === video.id;
        const ytId = extractYouTubeVideoId(video.url) ?? "";
        const libraryFit = fitByLang[parseStudyLang(video.lang) ?? "ja"];
        const fit = libraryFit.fit[ytId];
        const hasWatched = !!ytId && watched.has(ytId);
        // Suggest, never overwrite: only a video still tagged "unknown".
        const suggestWatched = hasWatched && progress === "unknown";
        const act = (fn: () => void) => () => {
          setMenuFor(null);
          fn();
        };
        return (
          <div key={video.id} className={`group relative flex flex-col rounded-xl shadow-sm hover:shadow-md transition-shadow ${ui.card}`}>
            <Link href={video.internalLink} className={`block rounded-xl focus:outline-none focus-visible:ring-2 ${darkMode ? "focus-visible:ring-[#88c0d0]" : "focus-visible:ring-indigo-500"}`}>
              <div className={`relative aspect-video overflow-hidden rounded-t-xl ${ui.skeleton}`}>
                <img
                  src={video.thumbnail}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover opacity-80 saturate-[.85] transition-all duration-300 group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105"
                />
                <span className="absolute top-1.5 left-1.5 flex rounded-full shadow ring-1 ring-black/10" title={langLabel}>
                  <Flag size={18} />
                  <span className="sr-only">{langLabel}</span>
                </span>
                <span className="absolute inset-0 hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true">
                  <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/55 backdrop-blur-sm">
                    <PlayIcon className="w-5 h-5 text-white translate-x-px" />
                  </span>
                </span>
              </div>
              <div className="px-3 pt-2.5">
                <h3 className={`text-sm font-medium leading-snug line-clamp-2 ${ui.title}`}>{video.title}</h3>
                <FitLine
                  ytId={ytId}
                  fit={fit}
                  watched={hasWatched}
                  scorable={libraryFit.ready && !fit}
                  scoreInView={libraryFit.scoreInView}
                  className={ui.muted}
                />
                {video.description && (
                  <p className={`mt-0.5 text-xs line-clamp-1 ${ui.muted}`}>{video.description}</p>
                )}
              </div>
            </Link>

            {/* Samples say so, and come off in one tap */}
            {video.starter && (
              <button
                type="button"
                onClick={() => onDelete(video.id)}
                aria-label="Remove sample video"
                title="Remove sample video"
                className="absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-0.5 pl-1.5 pr-1 py-0.5 rounded text-[10px] font-medium tracking-wide text-white bg-black/55 hover:bg-black/75 backdrop-blur-sm transition-colors"
              >
                Sample
                <XMarkIcon className="w-3 h-3" aria-hidden="true" />
              </button>
            )}

            <div className="mt-auto flex items-center justify-between gap-1 px-2 pt-1.5 pb-2">
              <button
                type="button"
                onClick={() => onSetProgress(video, next)}
                title={`Progress: ${capitalize(progress)} (tap to change)`}
                aria-label={`Progress: ${capitalize(progress)}. Change to ${capitalize(next)}`}
                className={`inline-flex items-center gap-1 h-7 px-1.5 rounded-full text-[11px] font-medium transition-colors ${progressStyle[progress]}`}
              >
                <ProgressIcon tag={progress} />
                {progress !== "unknown" && <span className="pr-0.5">{capitalize(progress)}</span>}
              </button>
              {suggestWatched && (
                <button
                  type="button"
                  onClick={() => onSetProgress(video, "learning")}
                  title="You have watched this - tap to tag it Learning"
                  aria-label="Watched: tag this video Learning"
                  className={`mr-auto inline-flex items-center gap-0.5 h-7 px-1.5 rounded-full text-[11px] transition-colors ${ui.iconBtn}`}
                >
                  <CheckIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  Watched
                </button>
              )}
              <button
                type="button"
                data-card-menu
                onClick={() => setMenuFor(menuOpen ? null : video.id)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Options for ${video.title}`}
                className={`p-1.5 rounded-md transition-colors ${ui.iconBtn}`}
              >
                <EllipsisHorizontalIcon className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            {/* Anchored to the card, not the button, so it never runs off a narrow phone */}
            {menuOpen && (
              <div role="menu" data-card-menu className={`absolute inset-x-1 sm:inset-x-auto sm:right-2 sm:w-44 bottom-11 z-20 py-1 rounded-lg shadow-lg ${ui.menu}`}>
                <button type="button" role="menuitem" onClick={act(() => onEdit(video))} className={`${menuItem} ${ui.menuItem}`}>
                  <PencilSquareIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Edit details
                </button>
                <button type="button" role="menuitem" onClick={act(() => onAddToPlaylist(video.id))} className={`${menuItem} ${ui.menuItem}`}>
                  <QueueListIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Add to playlist
                </button>
                <button type="button" role="menuitem" onClick={act(() => onDelete(video.id))} className={`${menuItem} ${ui.menuDanger}`}>
                  <TrashIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {video.starter ? "Remove sample" : "Remove"}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ============ Pagination ============

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  darkMode?: boolean;
};

const Pagination: React.FC<PaginationProps> = ({ currentPage, totalPages, onPageChange, darkMode = false }) => {
  if (totalPages <= 1) return null;

  // Build a windowed list of pages with "..." gaps, e.g. 1 ... 4 5 6 ... 12
  const pages: (number | "...")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || (p >= currentPage - 1 && p <= currentPage + 1)) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== "...") {
      pages.push("...");
    }
  }

  const btnBase = "inline-flex items-center justify-center min-w-[2rem] h-8 px-2 rounded-md text-sm font-medium transition-colors";
  const secondary = darkMode
    ? "text-[#d8dee9] hover:bg-[#4c566a] disabled:text-[#4c566a] disabled:hover:bg-transparent disabled:cursor-not-allowed"
    : "text-gray-700 hover:bg-gray-100 disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed";
  const active = darkMode ? "bg-[#5e81ac] text-white" : "bg-indigo-600 text-white";

  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-1 mt-6">
      <button
        type="button"
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
        aria-label="Previous page"
        className={`${btnBase} ${secondary}`}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>
      {pages.map((p, i) =>
        p === "..." ? (
          <span key={`ellipsis-${i}`} className={`px-1 text-sm ${darkMode ? "text-[#81a1c1]" : "text-gray-400"}`}>
            &#8230;
          </span>
        ) : (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            aria-current={p === currentPage ? "page" : undefined}
            className={`${btnBase} ${p === currentPage ? active : secondary}`}
          >
            {p}
          </button>
        )
      )}
      <button
        type="button"
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage === totalPages}
        aria-label="Next page"
        className={`${btnBase} ${secondary}`}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </nav>
  );
};

// ============ Edit Video Modal ============

interface EditVideoModalProps {
  darkMode: boolean;
  video: Video;
  onSave: (updatedVideo: {
    id: string;
    url: string;
    customTitle: string;
    customDescription: string;
    lang: string;
    categoryTags: string[];
    progressTag: string;
  }) => void;
  onClose: () => void;
}

const EditVideoModal: React.FC<EditVideoModalProps> = ({
  darkMode,
  video,
  onSave,
  onClose,
}) => {
  const [url, setUrl] = useState(video.url || '');
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [lang, setLang] = useState(video.lang || 'jp');
  const [categoryTags, setCategoryTags] = useState<string[]>(video.categoryTags || []);
  const [progressTag, setProgressTag] = useState(video.progressTag || 'unknown');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAllEditCategories, setShowAllEditCategories] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onSave({
        id: video.id,
        url,
        customTitle: title,
        customDescription: description,
        lang,
        categoryTags,
        progressTag,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleCategory = (cat: string) => {
    setCategoryTags((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 dark:bg-black/70"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className={`relative w-full max-w-lg max-h-[90vh] overflow-auto rounded-xl shadow-2xl ${
          darkMode ? 'bg-[#3b4252]' : 'bg-white'
        }`}
      >
        {/* Header */}
        <div
          className={`sticky top-0 flex items-center justify-between p-4 border-b ${
            darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'
          }`}
        >
          <h2
            className={`text-lg font-semibold flex items-center gap-2 ${
              darkMode ? 'text-[#eceff4]' : 'text-gray-900'
            }`}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit Video
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className={`p-1 rounded-lg transition-colors ${
              darkMode ? 'hover:bg-[#4c566a] text-[#81a1c1]' : 'hover:bg-gray-100 text-gray-500'
            }`}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Thumbnail Preview */}
          <div className="flex items-center gap-4">
            <img
              src={video.thumbnail}
              alt={video.title}
              className="w-24 h-16 object-cover rounded-lg"
            />
            <div className="flex-1 min-w-0">
              <p className={`text-xs truncate ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                Video ID: {video.id}
              </p>
            </div>
          </div>

          {/* YouTube URL */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              <div className="flex items-center gap-1.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                YouTube URL
              </div>
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              pattern="^(https?:\/\/)?((www|m)\.)?(youtube\.com|youtu\.be)\/.+$"
              title="Enter a valid YouTube URL"
              className={`w-full px-3 py-2 rounded-lg border ${
                darkMode
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]'
                  : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
              } focus:outline-none`}
            />
          </div>

          {/* Title */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video title"
              className={`w-full px-3 py-2 rounded-lg border ${
                darkMode
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]'
                  : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
              } focus:outline-none`}
            />
          </div>

          {/* Description */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Video description"
              rows={3}
              className={`w-full px-3 py-2 rounded-lg border resize-none ${
                darkMode
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]'
                  : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
              } focus:outline-none`}
            />
          </div>

          {/* Categories */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Categories
            </label>
            <div className="flex flex-wrap gap-2">
              {['podcast', 'tech', 'education', 'lifestyle', 'music', 'news', 'interview', 'drama', 'anime', 'documentary', 'gaming', 'vlog', 'cooking', 'sports', 'comedy', 'asmr', 'martial arts', 'real estate', 'other']
                .slice(0, showAllEditCategories ? undefined : 3)
                .map((cat) => (
                <label
                  key={cat}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer transition-all text-sm ${
                    categoryTags.includes(cat)
                      ? darkMode
                        ? 'bg-[#5e81ac]/30 border border-[#5e81ac] text-[#88c0d0]'
                        : 'bg-blue-50 border border-blue-400 text-blue-700'
                      : darkMode
                      ? 'bg-[#2e3440] border border-[#4c566a] text-[#d8dee9] hover:border-[#5e81ac]'
                      : 'bg-gray-50 border border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={categoryTags.includes(cat)}
                    onChange={() => toggleCategory(cat)}
                    className="sr-only"
                  />
                  <span className="font-medium capitalize">{cat}</span>
                </label>
              ))}
              {!showAllEditCategories && (
                <button
                  type="button"
                  onClick={() => setShowAllEditCategories(true)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                    darkMode
                      ? 'bg-[#4c566a] text-[#88c0d0] hover:bg-[#5e81ac]'
                      : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                  }`}
                >
                  +16 more
                </button>
              )}
              {showAllEditCategories && (
                <button
                  type="button"
                  onClick={() => setShowAllEditCategories(false)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                    darkMode
                      ? 'bg-[#4c566a] text-[#88c0d0] hover:bg-[#5e81ac]'
                      : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                  }`}
                >
                  Show less
                </button>
              )}
            </div>
          </div>

          {/* Progress */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Progress
            </label>
            <select
              aria-label="Progress status"
              value={progressTag}
              onChange={(e) => setProgressTag(e.target.value)}
              className={`w-full px-3 py-2 rounded-lg border ${
                darkMode
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]'
                  : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
              } focus:outline-none`}
            >
              {['unknown', 'learning', 'known'].map((prog) => (
                <option key={prog} value={prog}>
                  {prog.charAt(0).toUpperCase() + prog.slice(1)}
                </option>
              ))}
            </select>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode
                  ? 'text-[#d8dee9] hover:bg-[#4c566a]'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode
                  ? 'bg-[#5e81ac] text-[#eceff4] hover:bg-[#81a1c1] disabled:opacity-50'
                  : 'bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-50'
              }`}
            >
              {isSubmitting ? (
                <>
                  <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Saving...
                </>
              ) : (
                'Save Changes'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
