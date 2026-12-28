"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { makeAuthenticatedRequest } from "@/utils/api";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";

// Edge relation type labels & colors
const RELATION_LABELS: Record<string, { label: string; color: string }> = {
  shared_kanji: { label: "Shared Kanji", color: "bg-[#5e81ac]/20 text-[#5e81ac] dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]" },
  compound:     { label: "Compound",     color: "bg-[#81a1c1]/20 text-[#81a1c1] dark:bg-[#81a1c1]/30 dark:text-[#81a1c1]" },
  synonym:      { label: "Synonym",      color: "bg-[#a3be8c]/20 text-[#a3be8c] dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]" },
  antonym:      { label: "Antonym",      color: "bg-[#bf616a]/20 text-[#bf616a] dark:bg-[#bf616a]/30 dark:text-[#bf616a]" },
  shared_reading: { label: "Reading", color: "bg-[#88c0d0]/20 text-[#88c0d0]" },
};

const STATUS_STYLES: Record<string, { dot: string; label: string }> = {
  known:   { dot: "bg-emerald-400", label: "Known" },
  seen:    { dot: "bg-amber-400",   label: "Seen" },
  unknown: { dot: "bg-gray-400",    label: "New" },
};

interface NodeDetailPanelProps {
  word: string | null;
  token: string;
  onClose: () => void;
  onWordClick: (word: string) => void;
  onStatusChange?: (word: string, newStatus: string) => void;
  /* Absent on views where a neighbourhood makes no sense */
  onShowNeighbourhood?: (word: string) => void;
  /** Study language of the vocabulary. */
  lang?: "jp";
}

interface NodeData {
  word: string;
  reading: string;
  meaning: string;
  status: string;
  kanji: string[];
  sentences: Array<{
    sentence_original: string;
    sentence_english: string;
    videoUrl?: string;
    startTime?: number;
    endTime?: number;
  }>;
  videoSources?: Array<{
    videoUrl: string;
    videoTitle: string;
    sentenceCount: number;
  }>;
  connections: Record<string, Array<{
    word: string;
    status: string;
    metadata: Record<string, string>;
  }>>;
  source: string[];
  sentenceCount?: number;
  isMined?: boolean;
}

export default function NodeDetailPanel({ word, token, onClose, onWordClick, onStatusChange, onShowNeighbourhood, lang = "jp" }: NodeDetailPanelProps) {
  const [nodeData, setNodeData] = useState<NodeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  /* Connection lists are capped so a hub word can't fill the panel; the user
     opens the rest per relation type. Reset whenever the word changes. */
  const [expandedRelations, setExpandedRelations] = useState<Set<string>>(new Set());

  useEffect(() => { setExpandedRelations(new Set()); }, [word]);

  useEffect(() => {
    if (!word || !token) {
      setNodeData(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    makeAuthenticatedRequest("GET", `/f-api/v1/knowledge-graph/node/${encodeURIComponent(word)}${""}`, token)
      .then((res: any) => {
        if (!cancelled) {
          setNodeData(res.data || res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [word, token, false]);

  if (!word) return null;

  const statusStyle = STATUS_STYLES[nodeData?.status || "unknown"] || STATUS_STYLES.unknown;

  return (
    <div className="w-full lg:w-80 bg-white dark:bg-[#3b4252] rounded-xl shadow-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden flex flex-col max-h-[calc(100vh-220px)]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] flex items-center justify-between bg-gray-50 dark:bg-[#2e3440]">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">Word Details</h3>
        <button
          onClick={onClose}
          title="Close details panel"
          className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-16 bg-gray-200 dark:bg-[#434c5e] rounded-lg" />
            <div className="h-8 bg-gray-200 dark:bg-[#434c5e] rounded-lg" />
            <div className="h-24 bg-gray-200 dark:bg-[#434c5e] rounded-lg" />
          </div>
        ) : nodeData ? (
          <>
            {/* Word display */}
            <div className="text-center">
              <div className="text-4xl font-bold text-gray-900 dark:text-[#eceff4]" lang={"ja"}>
                {nodeData.word}
              </div>
              
              {nodeData.reading && (
                <div className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1">
                  {nodeData.reading}
                </div>
              )}
              {nodeData.meaning && (
                <div className="text-sm text-gray-700 dark:text-[#d8dee9] mt-1">
                  {nodeData.meaning}
                </div>
              )}
              <div className="flex items-center justify-center gap-2 mt-2">
                <span className={`w-2.5 h-2.5 rounded-full ${statusStyle.dot}`} />
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{statusStyle.label}</span>
              </div>

              {/* Status toggle buttons */}
              <div className="flex items-center justify-center gap-1.5 mt-3">
                {(["unknown", "seen", "known"] as const).map((s) => {
                  const st = STATUS_STYLES[s];
                  const isActive = nodeData?.status === s;
                  return (
                    <button
                      key={s}
                      disabled={updatingStatus || isActive}
                      onClick={async () => {
                        if (!word || !token || isActive) return;
                        setUpdatingStatus(true);
                        try {
                          await (makeAuthenticatedRequest(
                                "POST",
                                "/f-api/v1/user-vocabulary",
                                token,
                                { original: word, dictionary: word, status: s }
                              ));
                          // Other surfaces color from 12h IDB caches
                          notifyWordStatusWritten();
                          setNodeData((prev) => prev ? { ...prev, status: s } : prev);
                          onStatusChange?.(word, s);
                        } catch (e) {
                          console.error("Failed to update status:", e);
                        } finally {
                          setUpdatingStatus(false);
                        }
                      }}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all
                        ${isActive
                          ? "bg-[#5e81ac] text-white dark:bg-[#5e81ac] shadow-sm"
                          : "bg-gray-100 text-gray-500 dark:bg-[#434c5e] dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#4c566a]"
                        }
                        ${updatingStatus ? "opacity-50 cursor-not-allowed" : ""}
                      `}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Kanji breakdown */}
            {nodeData.kanji && nodeData.kanji.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-2">
                  {"Kanji"}
                </h4>
                {(
                <div className="flex gap-2 flex-wrap">
                  {nodeData.kanji.map((k) => (
                    <span
                      key={k}
                      className="w-10 h-10 flex items-center justify-center text-xl rounded-lg bg-sky-50 dark:bg-[#5e81ac]/20 text-gray-900 dark:text-[#eceff4] border border-sky-200 dark:border-[#5e81ac]/40"
                    >
                      {k}
                    </span>
                  ))}
                </div>
                )}
              </div>
            )}

            {/* Connections */}
            {nodeData.connections && Object.keys(nodeData.connections).length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-2">
                  Connections
                </h4>
                <div className="space-y-2">
                  {Object.entries(nodeData.connections).map(([relType, words]) => {
                    const base = RELATION_LABELS[relType] || { label: relType, color: "bg-gray-100 text-gray-600" };
                    const relStyle = base;
                    return (
                      <div key={relType}>
                        <div className={`inline-block text-[10px] font-medium px-2 py-0.5 rounded-md mb-1 ${relStyle.color}`}>
                          {relStyle.label} ({words.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(expandedRelations.has(relType) ? words : words.slice(0, 12)).map((conn) => {
                            const connStatus = STATUS_STYLES[conn.status] || STATUS_STYLES.unknown;
                            return (
                              <button
                                key={conn.word}
                                onClick={() => onWordClick(conn.word)}
                                className="flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] dark:hover:border-[#88c0d0] transition-colors"
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${connStatus.dot}`} />
                                <span className="text-gray-800 dark:text-[#d8dee9]">{conn.word}</span>
                                {conn.metadata?.sharedKanji && (
                                  <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
                                    ({conn.metadata.sharedKanji})
                                  </span>
                                )}
                              </button>
                            );
                          })}
                          {words.length > 12 && !expandedRelations.has(relType) && (
                            <button
                              onClick={() => setExpandedRelations((prev) => new Set(prev).add(relType))}
                              className="self-center text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                            >
                              +{words.length - 12} more
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {onShowNeighbourhood && (
                  <button
                    onClick={() => onShowNeighbourhood(word)}
                    className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 100-4 2 2 0 000 4zm0 0v12m0 0a2 2 0 100 4 2 2 0 000-4zm16-6a2 2 0 11-4 0 2 2 0 014 0zm-2 0H8" />
                    </svg>
                    Map this neighbourhood
                  </button>
                )}
              </div>
            )}

            {/* Mining Status Banner */}
            {nodeData.isMined && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#a3be8c]/10 dark:bg-[#a3be8c]/15 border border-[#a3be8c]/30 dark:border-[#a3be8c]/25">
                <svg className="w-4 h-4 text-[#a3be8c] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <div>
                  <span className="text-xs font-medium text-[#a3be8c]">Mined word</span>
                  <span className="text-[10px] text-gray-500 dark:text-[#81a1c1] ml-1.5">
                    {nodeData.sentenceCount || nodeData.sentences?.length || 0} sentence{(nodeData.sentenceCount || nodeData.sentences?.length || 0) !== 1 ? "s" : ""}
                    {nodeData.videoSources && nodeData.videoSources.length > 0 && (
                      <> from {nodeData.videoSources.length} video{nodeData.videoSources.length !== 1 ? "s" : ""}</>
                    )}
                  </span>
                </div>
              </div>
            )}

            {/* Video Sources */}
            {nodeData.videoSources && nodeData.videoSources.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-2">
                  Source Videos ({nodeData.videoSources.length})
                </h4>
                <div className="space-y-1.5">
                  {nodeData.videoSources.map((vs, i) => (
                    <a
                      key={i}
                      href={vs.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-2 p-2 rounded-lg bg-gray-50 dark:bg-[#2e3440] border border-gray-100 dark:border-[#4c566a] hover:border-[#bf616a]/40 dark:hover:border-[#bf616a]/40 transition-colors group"
                    >
                      {/* YouTube play icon */}
                      <div className="flex-shrink-0 w-8 h-8 rounded bg-[#bf616a]/10 dark:bg-[#bf616a]/20 flex items-center justify-center group-hover:bg-[#bf616a]/20 dark:group-hover:bg-[#bf616a]/30 transition-colors">
                        <svg className="w-4 h-4 text-[#bf616a]" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-gray-800 dark:text-[#d8dee9] truncate">
                          {vs.videoTitle || "Video"}
                        </div>
                        <div className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
                          {vs.sentenceCount} sentence{vs.sentenceCount !== 1 ? "s" : ""}
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Mined Sentences */}
            {nodeData.sentences && nodeData.sentences.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-2">
                  Mined Sentences ({nodeData.sentences.length})
                </h4>
                <div className="space-y-2">
                  {nodeData.sentences.map((s, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#2e3440] border border-gray-100 dark:border-[#4c566a]"
                    >
                      {/* Japanese sentence */}
                      <div className="text-sm text-gray-900 dark:text-[#eceff4] leading-relaxed">
                        {s.sentence_original}
                      </div>
                      {/* English translation */}
                      {s.sentence_english && (
                        <div className="text-xs text-gray-500 dark:text-[#81a1c1] mt-1 leading-relaxed">
                          {s.sentence_english}
                        </div>
                      )}
                      {/* Video link with timestamp */}
                      {s.videoUrl && (
                        <a
                          href={s.videoUrl + (s.startTime ? `&t=${Math.floor(s.startTime)}` : "")}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] text-[#5e81ac] dark:text-[#88c0d0] mt-1.5 hover:underline"
                        >
                          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                          {s.startTime != null ? (
                            <>Watch at {Math.floor(s.startTime / 60)}:{String(Math.floor(s.startTime % 60)).padStart(2, "0")}</>
                          ) : (
                            <>Source video</>
                          )}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions (Word Relations is Japanese-only) */}
            {(
            <div className="pt-2 border-t border-gray-100 dark:border-[#4c566a]">
              <Link
                href={`/word-relations?word=${encodeURIComponent(nodeData.word)}&language=Japanese`}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-[#5e81ac]/10 text-[#5e81ac] dark:bg-[#5e81ac]/20 dark:text-[#88c0d0] hover:bg-[#5e81ac]/20 dark:hover:bg-[#5e81ac]/30 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Explore in Word Relations
              </Link>
            </div>
            )}
          </>
        ) : (
          <div className="text-center text-sm text-gray-500 dark:text-[#81a1c1] py-8">
            Word not found
          </div>
        )}
      </div>
    </div>
  );
}
