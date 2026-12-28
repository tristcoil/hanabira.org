"use client";

import { useEffect, useState } from "react";
import { PlayCircleIcon } from "@heroicons/react/24/solid";
import { useParserStore } from "@/features/parser/store";

interface VideoMetadata {
  id: string;
  title: string;
  url: string;
  author_name?: string;
  lang?: string;
}

const LANG_NAME: Record<string, string> = { ja: "Japanese" };

function ExampleVideos() {
  const [videos, setVideos] = useState<VideoMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const targetLanguage = useParserStore((s) => s.targetLanguage);

  const videoIds = [
    // Japanese examples
    { id: "-cbuS40rNSw", lang: "ja" },
    { id: "UQ05S65tKPc", lang: "ja" },
    { id: "2ySIJ1wj4UE", lang: "ja" },
    { id: "7_6OMDtbA7E", lang: "ja" },
    { id: "mjzZ5i9i2rY", lang: "ja" },
    { id: "r20IdWOSBFE", lang: "ja" },
    { id: "jSTH9NQoSUs", lang: "ja" },
  ];

  useEffect(() => {
    const fetchVideoMetadata = async () => {
      try {
        const videoPromises = videoIds.map(async (entry) => {
          const url = `https://www.youtube.com/watch?v=${entry.id}`;
          try {
            const response = await fetch(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`
            );
            if (response.ok) {
              const data = await response.json();
              return {
                id: entry.id,
                title: data.title || "YouTube Video",
                url,
                author_name: data.author_name,
                lang: entry.lang,
              };
            }
          } catch (error) {
            console.error(`Error fetching metadata for ${entry.id}:`, error);
          }
          // Fallback if fetch fails
          return {
            id: entry.id,
            title: "YouTube Video",
            url,
            lang: entry.lang,
          };
        });

        const videoData = await Promise.all(videoPromises);
        setVideos(videoData);
      } catch (error) {
        console.error("Error fetching video metadata:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchVideoMetadata();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="w-full">
      <h3 className="text-lg font-semibold mb-4 text-gray-800 dark:text-nord6">
        Example Videos ({LANG_NAME[targetLanguage] ?? 'Japanese'})
      </h3>
      {loading ? (
        <div className="flex items-center justify-center py-8">
          <div className="text-gray-500 dark:text-nord4/60">Loading videos...</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {videos.filter((v) => (v.lang || 'ja') === targetLanguage).map((video) => (
            <a
              key={video.id}
              href={`/text-parser?type=youtube&url=${encodeURIComponent(video.url)}${video.lang ? `&lang=${video.lang}` : ''}`}
              className="group relative block rounded-lg overflow-hidden bg-gray-100 dark:bg-nord1 hover:shadow-lg transition-all duration-200 hover:scale-105"
            >
              {/* Thumbnail */}
              <div className="relative aspect-video bg-gray-200 dark:bg-nord2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`}
                  alt={video.title}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
                {/* Play icon overlay */}
                <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-0 group-hover:bg-opacity-30 transition-all duration-200">
                  <PlayCircleIcon className="w-16 h-16 text-white opacity-0 group-hover:opacity-90 transition-opacity duration-200" />
                </div>
              </div>
              {/* Video title and author */}
              <div className="p-3">
                <h3 className="text-sm font-medium text-gray-800 dark:text-nord4 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-[#88c0d0] transition-colors">
                  {video.title}
                </h3>
                {video.author_name && (
                  <p className="text-xs text-gray-500 dark:text-nord4/60 mt-1">
                    {video.author_name}
                  </p>
                )}
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default ExampleVideos;
