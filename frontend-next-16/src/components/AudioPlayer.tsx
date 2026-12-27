"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  PlayIcon,
  PauseIcon,
  ArrowPathRoundedSquareIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
} from "@heroicons/react/24/solid";

interface AudioPlayerProps {
  src: string;
  title?: string;
  className?: string;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ src, title, className = "" }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      if (audio.duration) {
        setProgress((audio.currentTime / audio.duration) * 100);
      }
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    const handleEnded = () => {
      if (!isLooping) {
        setIsPlaying(false);
        setProgress(0);
        setCurrentTime(0);
      }
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [isLooping]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const toggleLoop = () => {
    setIsLooping(!isLooping);
  };

  const toggleMute = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (audio && duration) {
      const newTime = (parseFloat(e.target.value) / 100) * duration;
      audio.currentTime = newTime;
      setCurrentTime(newTime);
      setProgress(parseFloat(e.target.value));
    }
  };

  const cyclePlaybackRate = () => {
    const rates = [0.5, 0.75, 1, 1.25, 1.5];
    const currentIdx = rates.indexOf(playbackRate);
    const nextIdx = (currentIdx + 1) % rates.length;
    setPlaybackRate(rates[nextIdx]);
  };

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  // No src: an empty string would resolve to the page URL and fail to decode.
  if (!src) return null;

  return (
    <div
      className={`bg-white dark:bg-[#3b4252] rounded-xl shadow-md border border-gray-200 dark:border-[#4c566a] p-4 ${className}`}
    >
      <audio ref={audioRef} src={src} preload="metadata" />

      {/* Title */}
      {title && (
        <div className="mb-3 text-sm font-medium text-gray-700 dark:text-[#d8dee9] truncate">
          {title}
        </div>
      )}

      {/* Progress Bar */}
      <div className="mb-3">
        <input
          type="range"
          min="0"
          max="100"
          value={progress}
          onChange={handleSeek}
          className="w-full h-2 bg-gray-200 dark:bg-[#4c566a] rounded-lg appearance-none cursor-pointer accent-[#88c0d0]"
        />
        <div className="flex justify-between mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {/* Play/Pause */}
          <button
            onClick={togglePlay}
            className={`p-3 rounded-full transition-colors ${
              isPlaying
                ? "bg-[#88c0d0] text-white"
                : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#88c0d0] hover:bg-[#88c0d0]/20"
            }`}
          >
            {isPlaying ? (
              <PauseIcon className="h-5 w-5" />
            ) : (
              <PlayIcon className="h-5 w-5" />
            )}
          </button>

          {/* Loop */}
          <button
            onClick={toggleLoop}
            className={`p-2 rounded-full transition-colors ${
              isLooping
                ? "bg-[#5e81ac] text-white"
                : "text-gray-400 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
            }`}
            title={isLooping ? "Disable loop" : "Enable loop"}
          >
            <ArrowPathRoundedSquareIcon className="h-4 w-4" />
          </button>

          {/* Mute */}
          <button
            onClick={toggleMute}
            className={`p-2 rounded-full transition-colors ${
              isMuted
                ? "bg-[#bf616a] text-white"
                : "text-gray-400 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
            }`}
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? (
              <SpeakerXMarkIcon className="h-4 w-4" />
            ) : (
              <SpeakerWaveIcon className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Speed Control */}
        <button
          onClick={cyclePlaybackRate}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors"
        >
          {playbackRate}x
        </button>
      </div>
    </div>
  );
};

export default AudioPlayer;
