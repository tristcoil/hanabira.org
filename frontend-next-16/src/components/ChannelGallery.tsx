"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

export interface ChannelEntry {
  name: string;
  handle: string; // e.g. GameGengo
  url: string;
  category: string; // Podcasts, Grammar, etc.
  description?: string;
}

interface ChannelGalleryProps {
  channels: ChannelEntry[];
  darkMode?: boolean;
}

interface ChannelMeta {
  ogImage?: string;
  title?: string;
  description?: string;
  subscribers?: string; // optional from API if available
}

// Generate a consistent color based on channel name
function getPlaceholderColor(name: string): string {
  const colors = [
    'from-blue-400 to-blue-600',
    'from-purple-400 to-purple-600',
    'from-pink-400 to-pink-600',
    'from-indigo-400 to-indigo-600',
    'from-teal-400 to-teal-600',
    'from-cyan-400 to-cyan-600',
    'from-emerald-400 to-emerald-600',
    'from-rose-400 to-rose-600',
    'from-amber-400 to-amber-600',
    'from-violet-400 to-violet-600',
  ];
  const hash = name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

// Get initials from channel name (1-2 characters)
function getInitials(name: string): string {
  const words = name.split(/[\s\-_]+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

// Placeholder component for channels without images
const ChannelPlaceholder: React.FC<{ name: string; darkMode?: boolean }> = ({ name, darkMode }) => {
  const colorClass = getPlaceholderColor(name);
  const initials = getInitials(name);
  
  return (
    <div className={`w-full h-full flex items-center justify-center bg-gradient-to-br ${colorClass} rounded-full`}>
      <span className="text-white font-bold text-lg drop-shadow-sm">{initials}</span>
    </div>
  );
};

// Fetch channel metadata via lightweight API route that scrapes OG tags.
async function fetchChannelMeta(url: string): Promise<ChannelMeta> {
  try {
    const res = await fetch(`/api/channel-meta?url=${encodeURIComponent(url)}`);
    if (!res.ok) return {};
    return await res.json();
  } catch (e) {
    return {};
  }
}

const ChannelGallery: React.FC<ChannelGalleryProps> = ({ channels, darkMode = false }) => {
  const [metaMap, setMetaMap] = useState<Record<string, ChannelMeta>>({});
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  // Incremental fetch: update cards as soon as each request completes.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      for (const c of channels) {
        fetchChannelMeta(c.url).then(meta => {
          if (cancelled) return;
            setMetaMap(prev => ({ ...prev, [c.handle]: meta }));
        });
      }
    };
    load();
    return () => { cancelled = true; };
  }, [channels]);

  const grouped = channels.reduce<Record<string, ChannelEntry[]>>((acc, c) => {
    acc[c.category] = acc[c.category] || [];
    acc[c.category].push(c);
    return acc;
  }, {});

  const handleImageError = (handle: string) => {
    setImageErrors(prev => ({ ...prev, [handle]: true }));
  };

  return (
    <div className="space-y-8">
      {Object.entries(grouped).map(([category, list]) => (
        <div key={category}>
          <h3 className={`text-lg font-semibold mb-3 ${darkMode ? 'text-[#88c0d0]' : 'text-gray-800'}`}>{category}</h3>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {list.map(channel => {
              const meta = metaMap[channel.handle];
              const loading = !meta;
              const hasImageError = imageErrors[channel.handle];
              const imgUrl = meta?.ogImage;
              const showPlaceholder = !imgUrl || hasImageError;
              
              return (
                <div
                  key={channel.handle}
                  className={`rounded-md border shadow-sm flex items-start gap-3 p-3 transition hover:shadow-md hover:-translate-y-0.5 ${darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'}`}
                >
                  <Link href={channel.url} target="_blank" className="flex-shrink-0" aria-label={`Open ${channel.name} channel`}>
                    <div className="relative w-16 h-16 rounded-full overflow-hidden bg-gray-100 dark:bg-[#2e3440]">
                      {loading ? (
                        <div className={`w-full h-full animate-pulse ${darkMode ? 'bg-[#434c5e]' : 'bg-gray-200'}`} />
                      ) : showPlaceholder ? (
                        <ChannelPlaceholder name={channel.name} darkMode={darkMode} />
                      ) : (
                        <Image
                          src={imgUrl}
                          alt={channel.name}
                          fill
                          sizes="64px"
                          className="object-cover"
                          onError={() => handleImageError(channel.handle)}
                        />
                      )}
                    </div>
                  </Link>
                  <div className="flex flex-col min-w-0">
                    <div className="mb-0.5">
                      <Link
                        href={channel.url}
                        target="_blank"
                        className={`block text-sm font-bold leading-snug break-words ${darkMode ? 'text-[#eceff4] hover:text-[#d8dee9]' : 'text-gray-900 hover:text-gray-700'}`}
                      >
                        {channel.name}
                      </Link>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${darkMode ? 'bg-[#434c5e] text-[#81a1c1]' : 'bg-gray-100 text-gray-600'}`}>@{channel.handle}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      {loading && (
                        <span className={`h-3 w-8 rounded animate-pulse ${darkMode ? 'bg-[#434c5e]' : 'bg-gray-200'}`}></span>
                      )}
                      {!loading && meta?.subscribers && (
                        <span className={`text-[10px] font-medium ${darkMode ? 'text-[#a3be8c]' : 'text-green-600'}`}>{meta.subscribers}</span>
                      )}
                      {!loading && meta?.title && meta.title !== channel.name && (
                        <span className={`text-[10px] truncate max-w-[140px] ${darkMode ? 'text-[#81a1c1]' : 'text-gray-600'}`}>{meta.title}</span>
                      )}
                    </div>
                    <div className="mt-1">
                      {loading ? (
                        <div className={`space-y-1`}> 
                          <div className={`h-2.5 w-40 rounded animate-pulse ${darkMode ? 'bg-[#434c5e]' : 'bg-gray-200'}`}></div>
                          <div className={`h-2.5 w-32 rounded animate-pulse ${darkMode ? 'bg-[#434c5e]' : 'bg-gray-200'}`}></div>
                        </div>
                      ) : (
                        (meta?.description || channel.description) && (
                          <div className={`text-[11px] leading-snug line-clamp-3 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>{meta?.description || channel.description}</div>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ChannelGallery;
