"use client";

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
  useReactFlow,
  Controls,
  MiniMap,
  Background,
  BackgroundVariant,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";

import GrammarNode from "@/components/GrammarNode";
import GrammarDetailPanel from "@/components/GrammarDetailPanel";
import { pointsForLang } from "@/features/knowledge/grammarStatus";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import type { StudyLang } from "@/lib/studyLang";

type MapLang = "jp";
/** The study language of each map; the grammar status is read per language. */
const STUDY_LANG: Record<MapLang, StudyLang> = { jp: "ja" };
/** JLPT level labels, easiest first. */
const LEVELS_BY_LANG: Record<MapLang, string[]> = {
  jp: ["N5", "N4", "N3", "N2", "N1"],
};
const levelName = (lv: string) => lv;

/* ─── Types ──────────────────────────────────────────────── */
interface ApiGrammarNode {
  id: string;
  title: string;
  jpPattern: string;
  shortExplanation: string;
  formation: string;
  jlptLevel: string | null;
  pTag: string;
  sTag: string;
  difficulty: string;
  hasUserData: boolean;
  semanticCategories: string[];
  formationFamilies: string[];
  exampleCount: number;
}

interface ApiGrammarEdge {
  source: string;
  target: string;
  relationType: string;
  label: string;
  strength: number;
}

/* ─── Cluster label node - graph-space so it pans/zooms with canvas ── */
function ClusterLabelNode({ data }: { data: { label: string; count: number } }) {
  return (
    <div className="w-[200px] text-center pointer-events-none select-none">
      <span className="inline-block px-3 py-1 rounded-lg text-sm font-semibold bg-white/80 dark:bg-[#3b4252]/80 backdrop-blur-sm border border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] shadow-sm">
        {data.label} <span className="text-gray-400 dark:text-[#81a1c1] font-normal">({data.count})</span>
      </span>
    </div>
  );
}

const nodeTypes = { grammar: GrammarNode, clusterLabel: ClusterLabelNode };

const NODE_W = 220;
const NODE_H = 130;

type LayoutMode = "jlpt" | "function";
type ScopeMode = "all" | "user";

/* Edge type colors */
const EDGE_COLORS: Record<string, string> = {
  same_function: "#a3be8c",
  same_formation: "#d08770",
};

/* ─── Cluster grid layout ────────────────────────────────── */
function applyClusterLayout(
  nodes: any[],
  edges: any[],
  groupKey: "jlptLevel" | "semanticCategory",
): { nodes: any[]; edges: any[] } {
  const groups: Record<string, any[]> = {};

  if (groupKey === "jlptLevel") {
    const LEVELS = [...LEVELS_BY_LANG.jp, null];
    for (const level of LEVELS) {
      const key = level ?? "Other";
      groups[key] = nodes.filter((n) => (n.data?.jlptLevel ?? null) === level);
    }
  } else {
    for (const node of nodes) {
      const cats: string[] = node.data?.semanticCategories || [];
      const cat = cats[0] || "Uncategorized";
      (groups[cat] ??= []).push(node);
    }
  }

  const orderedKeys = Object.keys(groups).filter((k) => groups[k].length > 0);
  if (groupKey === "jlptLevel") {
    const ORDER = [...LEVELS_BY_LANG.jp, "Other"];
    orderedKeys.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  } else {
    orderedKeys.sort((a, b) => {
      if (a === "Uncategorized") return 1;
      if (b === "Uncategorized") return -1;
      return groups[b].length - groups[a].length;
    });
  }

  // Cluster membership lookup so cross-cluster edges can be dropped -
  // they span the whole canvas and read as noise in a grid layout
  const nodeGroup = new Map<string, string>();
  for (const key of orderedKeys) {
    for (const n of groups[key]) nodeGroup.set(n.id, key);
  }
  const intraEdges = edges.filter((e) => nodeGroup.get(e.source) === nodeGroup.get(e.target));

  const laidOutNodes: any[] = [];
  const COL_PAD = 80;
  const ROW_PAD = 140;
  const cellW = NODE_W + 16;
  const cellH = NODE_H + 16;
  // Wrap group blocks into rows so many small groups (Function view has
  // 30+) don't form one endless strip
  const TARGET_W = 5200;
  let xOffset = 0;
  let yOffset = 0;
  let rowMaxH = 0;

  for (const key of orderedKeys) {
    const group = groups[key];
    // Roughly square blocks instead of 3-wide towers
    const cols = Math.min(12, Math.max(3, Math.ceil(Math.sqrt(group.length * 0.9))));
    const colWidth = Math.max(cols * cellW, NODE_W);
    const blockH = Math.ceil(group.length / cols) * cellH + 40;

    if (xOffset > 0 && xOffset + colWidth > TARGET_W) {
      xOffset = 0;
      yOffset += rowMaxH + ROW_PAD;
      rowMaxH = 0;
    }

    laidOutNodes.push({
      id: `__cluster_label_${key}`,
      type: "clusterLabel",
      data: { label: key, count: group.length },
      position: { x: xOffset + colWidth / 2 - 100, y: yOffset - 60 },
      selectable: false,
      draggable: false,
    });

    group.forEach((node, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      laidOutNodes.push({
        ...node,
        position: { x: xOffset + col * cellW, y: yOffset + 40 + row * cellH },
      });
    });

    xOffset += colWidth + COL_PAD;
    rowMaxH = Math.max(rowMaxH, blockH);
  }

  return { nodes: laidOutNodes, edges: intraEdges };
}

/* ─── Ego (focus) layout: selected node centered, 1-hop ring ── */
function applyEgoLayout(
  center: any,
  neighbors: any[],
): any[] {
  const positioned = [{ ...center, position: { x: 0, y: 0 } }];
  const r = Math.max(340, neighbors.length * 44);
  neighbors.forEach((node, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(neighbors.length, 1);
    positioned.push({
      ...node,
      position: { x: Math.round(r * Math.cos(angle)), y: Math.round(r * Math.sin(angle)) },
    });
  });
  return positioned;
}

/* ═══════════════════════════════════════════════════════════ */
/* Main Page Component                                        */
/* ═══════════════════════════════════════════════════════════ */
export default function GrammarMapPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#5e81ac] border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <ReactFlowProvider>
        <GrammarMapInner />
      </ReactFlowProvider>
    </Suspense>
  );
}

function GrammarMapInner() {
  const { user } = useUser();
  const reactFlowInstance = useReactFlow();
  const searchParams = useSearchParams();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });

  /* Data */
  const [rawNodes, setRawNodes] = useState<ApiGrammarNode[]>([]);
  const [rawEdges, setRawEdges] = useState<ApiGrammarEdge[]>([]);
  const [stats, setStats] = useState<Record<string, any>>({});

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  /* UI */
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("function");
  const lang: MapLang = "jp";

  /* Filters (grid mode) */
  const [jlptFilter, setJlptFilter] = useState<string | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [scopeMode, setScopeMode] = useState<ScopeMode>("all");
  const [srsFilter, setSrsFilter] = useState("");
  const [showEdges, setShowEdges] = useState(false);
  const jlptAutoSet = useRef(false);
  const initialFocusHandled = useRef(false);
  const lastLayoutSig = useRef<string | null>(null);

  // Auth tokens
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // SRS knowledge overlay - this language's points only
  const { status: grammarStatus } = useGrammarStatus(STUDY_LANG[lang]);
  const srsPoints = useMemo(
    () => grammarStatus ? pointsForLang(grammarStatus, STUDY_LANG[lang]) : null,
    [grammarStatus, lang]
  );
  const srsCounts = useMemo(() => {
    let known = 0;
    let learning = 0;
    for (const p of Object.values(srsPoints ?? {})) {
      if (p.s >= 4) known++;
      else if (p.s === 3) learning++;
    }
    return { known, learning };
  }, [srsPoints]);

  // Fetch data
  useEffect(() => {
    if (!tokens.idToken) return;
    setLoading(true);

    const q = new URLSearchParams();
    if (scopeMode === "user") q.set("scope", "user");
    const url = `/f-api/v1/grammar-graph${q.toString() ? `?${q}` : ""}`;

    makeAuthenticatedRequest("GET", url, tokens.idToken)
      .then((data: any) => {
        setRawNodes(data.nodes || []);
        setRawEdges(data.edges || []);
        setStats(data.stats || {});
        setError(null);
      })
      .catch((err: any) => {
        console.error("Failed to fetch grammar graph:", err);
        setError("Failed to load grammar data");
      })
      .finally(() => setLoading(false));
  }, [tokens.idToken, scopeMode, lang]);


  // Auto-default to the first level when there are many grammar points
  useEffect(() => {
    if (jlptAutoSet.current || rawNodes.length === 0) return;
    if (rawNodes.length > 50) {
      setJlptFilter(LEVELS_BY_LANG[lang][0]);
      jlptAutoSet.current = true;
    }
  }, [rawNodes]);

  // Adjacency map from all edges (drives ego mode + related list)
  const adjacency = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of rawEdges) {
      if (!map.has(e.source)) map.set(e.source, new Set());
      if (!map.has(e.target)) map.set(e.target, new Set());
      map.get(e.source)!.add(e.target);
      map.get(e.target)!.add(e.source);
    }
    return map;
  }, [rawEdges]);

  /* URL ?focus= sync */
  const setFocusParam = useCallback((title: string | null) => {
    const url = new URL(window.location.href);
    if (title) url.searchParams.set("focus", title);
    else url.searchParams.delete("focus");
    window.history.replaceState({}, "", url.toString());
  }, []);

  // Deep link on initial load
  useEffect(() => {
    if (initialFocusHandled.current || loading || rawNodes.length === 0) return;
    const focus = searchParams.get("focus");
    if (focus && rawNodes.some((n) => n.id === focus)) {
      initialFocusHandled.current = true;
      setSelectedTitle(focus);
    }
  }, [loading, rawNodes, searchParams]);

  // Only the SRS filter re-lays out the grid when the status refreshes.
  const srsFilterPoints = srsFilter ? srsPoints : null;
  /* Grid data - filters apply to browsing, not to ego mode */
  const filteredData = useMemo(() => {
    let fNodes = rawNodes;

    if (jlptFilter) fNodes = fNodes.filter((n) => n.jlptLevel === jlptFilter);
    if (difficultyFilter) fNodes = fNodes.filter((n) => n.difficulty === difficultyFilter);
    if (srsFilter && srsFilterPoints) {
      fNodes = fNodes.filter((n) => {
        const s = srsFilterPoints[n.id]?.s ?? 0;
        if (srsFilter === "known") return s >= 4;
        if (srsFilter === "learning") return s === 3;
        return s <= 2; // "new": never reviewed (or not in the deck at all; 2 = quiz practice only)
      });
    }
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      fNodes = fNodes.filter(
        (n) =>
          n.title.toLowerCase().includes(term) ||
          n.jpPattern.toLowerCase().includes(term) ||
          n.shortExplanation.toLowerCase().includes(term) ||
          n.semanticCategories.some((c) => c.toLowerCase().includes(term))
      );
    }

    const visibleIds = new Set(fNodes.map((n) => n.id));
    const fEdges = rawEdges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
    return { nodes: fNodes, edges: fEdges };
  }, [rawNodes, rawEdges, jlptFilter, difficultyFilter, searchTerm, srsFilter, srsFilterPoints]);

  /* Ego data - selected node + 1-hop neighbors from ALL levels */
  const egoData = useMemo(() => {
    if (!selectedTitle) return null;
    const center = rawNodes.find((n) => n.id === selectedTitle);
    if (!center) return null;
    const neighborIds = adjacency.get(selectedTitle) ?? new Set<string>();
    const neighbors = rawNodes.filter((n) => neighborIds.has(n.id));
    const egoEdges = rawEdges.filter(
      (e) =>
        e.source === selectedTitle ||
        e.target === selectedTitle ||
        (neighborIds.has(e.source) && neighborIds.has(e.target))
    );
    return { center, neighbors, edges: egoEdges };
  }, [selectedTitle, rawNodes, rawEdges, adjacency]);

  // The SRS overlay reaches the layout through a ref: a status refresh (tab
  // focus, a grammar write) patches node data below instead of re-laying out
  // the map, which would reset nodes the learner dragged.
  const srsRef = useRef(srsPoints);
  srsRef.current = srsPoints;
  const toRfNode = useCallback((n: ApiGrammarNode, extra: Record<string, any> = {}) => {
    const srs = srsRef.current?.[n.id] ?? null;
    return {
      id: n.id,
      type: "grammar",
      data: {
        jpPattern: n.jpPattern,
        title: n.title,
        shortExplanation: n.shortExplanation,
        difficulty: n.difficulty,
        hasUserData: n.hasUserData,
        jlptLevel: n.jlptLevel,
        semanticCategories: n.semanticCategories,
        formationFamilies: n.formationFamilies,
        srsPoint: srs,
        srsLang: STUDY_LANG[lang],
        ...extra,
      },
      position: { x: 0, y: 0 },
    };
  }, [lang]);

  useEffect(() => {
    setNodes((prev: any[]) =>
      prev.map((n) =>
        n.type === "grammar" ? { ...n, data: { ...n.data, srsPoint: srsPoints?.[n.id] ?? null } } : n
      )
    );
  }, [srsPoints, setNodes]);

  /* Build ReactFlow elements - ego mode when a node is selected, grid otherwise */
  useEffect(() => {
    let sig: string;

    if (egoData) {
      const { center, neighbors, edges: egoEdges } = egoData;
      const centerNode = toRfNode(center, { isSelected: true });
      const neighborNodes = [...neighbors]
        .sort((a, b) => (a.jlptLevel || "").localeCompare(b.jlptLevel || "") || a.id.localeCompare(b.id))
        .map((n) =>
          toRfNode(n, {
            isConnected: true,
            isCrossLevel: n.jlptLevel !== center.jlptLevel,
          })
        );

      const rfEdges = egoEdges.map((e) => {
        const touchesCenter = e.source === center.id || e.target === center.id;
        return {
          id: `e-${e.source}|${e.target}|${e.relationType}`,
          source: e.source,
          target: e.target,
          label: touchesCenter ? e.label : undefined,
          labelStyle: { fontSize: 10, fill: "#6b7280" },
          labelBgStyle: { fillOpacity: 0.8 },
          animated: false,
          style: {
            stroke: EDGE_COLORS[e.relationType] || "#88c0d0",
            strokeWidth: touchesCenter ? 2 : 1,
            opacity: touchesCenter ? 0.85 : 0.25,
          },
        };
      });

      setNodes(applyEgoLayout(centerNode, neighborNodes));
      setEdges(rfEdges);
      sig = `ego|${center.id}`;
    } else {
      if (filteredData.nodes.length === 0) {
        setNodes([]);
        setEdges([]);
        lastLayoutSig.current = null;
        return;
      }

      const rfNodes = filteredData.nodes.map((n) => toRfNode(n));
      const rfEdges = showEdges
        ? filteredData.edges.map((e) => ({
            id: `e-${e.source}|${e.target}|${e.relationType}`,
            source: e.source,
            target: e.target,
            animated: false,
            style: {
              stroke: EDGE_COLORS[e.relationType] || "#88c0d0",
              strokeWidth: 1.5,
              opacity: 0.5,
            },
          }))
        : [];

      const result = applyClusterLayout(
        rfNodes,
        rfEdges,
        layoutMode === "jlpt" ? "jlptLevel" : "semanticCategory"
      );
      setNodes(result.nodes);
      setEdges(result.edges);
      sig = `grid|${layoutMode}|${showEdges}|${filteredData.nodes.map((n) => n.id).join(",")}`;
    }

    // Re-fit when the visible structure changes (mode, filters, focus target)
    if (lastLayoutSig.current !== sig) {
      const isFirst = lastLayoutSig.current === null;
      lastLayoutSig.current = sig;
      if (!isFirst) {
        const t = setTimeout(() => {
          reactFlowInstance.fitView({ padding: egoData ? 0.25 : 0.15, maxZoom: egoData ? 1.0 : 0.9, duration: 400 });
        }, 80);
        return () => clearTimeout(t);
      }
    }
  }, [egoData, filteredData, layoutMode, showEdges, toRfNode, reactFlowInstance, setNodes, setEdges]);

  /* ─── Handlers ─────────────────────────────────────────── */
  const focusNode = useCallback((title: string) => {
    setSelectedTitle(title);
    setFocusParam(title);
  }, [setFocusParam]);

  const exitFocus = useCallback(() => {
    setSelectedTitle(null);
    setFocusParam(null);
  }, [setFocusParam]);

  const handleNodeClick = useCallback((_: any, node: any) => {
    if (node.type !== "grammar") return;
    focusNode(node.id);
  }, [focusNode]);

  // Escape exits focus mode
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      exitFocus();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [exitFocus]);

  // Difficulty change callback (from detail panel)
  const handleDifficultyChange = useCallback((title: string, newDiff: string) => {
    setRawNodes((prev) =>
      prev.map((n) => n.title === title ? { ...n, difficulty: newDiff, hasUserData: true } : n)
    );
  }, []);

  // Related grammar list for the detail panel
  const relatedGrammar = useMemo(() => {
    if (!selectedTitle) return [];
    const neighborIds = adjacency.get(selectedTitle);
    if (!neighborIds || neighborIds.size === 0) return [];

    const edgeTypeMap = new Map<string, string>();
    for (const e of rawEdges) {
      if (e.source === selectedTitle) edgeTypeMap.set(e.target, e.relationType);
      else if (e.target === selectedTitle) edgeTypeMap.set(e.source, e.relationType);
    }

    const nodeMap = new Map(rawNodes.map((n) => [n.id, n]));
    return Array.from(neighborIds)
      .map((id) => {
        const node = nodeMap.get(id);
        if (!node) return null;
        return {
          id: node.id,
          title: node.title,
          jpPattern: node.jpPattern,
          jlptLevel: node.jlptLevel,
          relationType: edgeTypeMap.get(id) || "same_function",
        };
      })
      .filter(Boolean) as Array<{
        id: string; title: string; jpPattern: string; jlptLevel: string | null; relationType: string;
      }>;
  }, [selectedTitle, adjacency, rawEdges, rawNodes]);

  // Clicking a related grammar item recenters the ego graph
  const handleRelatedClick = useCallback((grammarId: string) => {
    focusNode(grammarId);
  }, [focusNode]);

  // Stable MiniMap color callback
  const miniMapNodeColor = useCallback((n: any) => {
    const diff = n.data?.difficulty;
    if (diff === "easy") return "#a3be8c";
    if (diff === "medium") return "#ebcb8b";
    if (diff === "hard") return "#bf616a";
    return "#81a1c1";
  }, []);

  /* ─── Render ───────────────────────────────────────────── */



  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex flex-col">
      {/* Toolbar */}
      <div className="bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a] shadow-sm">
        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          {/* Left: title + count */}
          <div className="flex items-center gap-3">
            <h1 className="text-sm font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-1.5">
              <svg className="w-4 h-4 text-[#5e81ac]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              Grammar Map
            </h1>
            {!loading && (
              <span className="text-xs text-gray-500 dark:text-[#81a1c1] whitespace-nowrap">
                {egoData
                  ? `${egoData.neighbors.length} related · Esc to go back`
                  : `${filteredData.nodes.length}${jlptFilter || difficultyFilter || searchTerm ? ` / ${rawNodes.length}` : ""} grammar points`}
              </span>
            )}
          </div>

          {/* Center: search */}
          <div className="flex-1 max-w-xs min-w-[140px]">
            <div className="relative">
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search grammar..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  if (e.target.value && selectedTitle) exitFocus();
                }}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-1 focus:ring-[#5e81ac]"
              />
            </div>
          </div>

          {/* Right: controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Back to map - focus mode only */}
            {egoData && (
              <button
                onClick={exitFocus}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#5e81ac] text-white border border-[#5e81ac] shadow-sm hover:bg-[#81a1c1] transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Back to map
              </button>
            )}

            {/* Edges toggle - grid mode only */}
            {!egoData && !loading && filteredData.nodes.length > 0 && (
              <button
                onClick={() => setShowEdges((v) => !v)}
                title={showEdges ? "Hide relationship edges" : "Show relationship edges (within each group)"}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                  showEdges
                    ? "bg-[#a3be8c] text-white border-[#a3be8c] shadow-sm"
                    : "bg-gray-50 text-gray-600 border-gray-200 dark:bg-[#434c5e] dark:text-[#d8dee9] dark:border-[#4c566a] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <span className="hidden sm:inline">Edges</span>
              </button>
            )}

            {/* Scope toggle: All / My Grammar */}
            <div className="flex items-center rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
              {([
                { key: "all" as ScopeMode, label: "All Grammar", icon: "M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" },
                { key: "user" as ScopeMode, label: "My Grammar", icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" },
              ]).map((mode) => (
                <button
                  key={mode.key}
                  onClick={() => setScopeMode(mode.key)}
                  title={mode.label}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    scopeMode === mode.key
                      ? "bg-[#a3be8c] text-white"
                      : "bg-gray-50 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                  }`}
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mode.icon} />
                  </svg>
                  <span className="hidden sm:inline">{mode.label}</span>
                </button>
              ))}
            </div>

            {/* Layout segmented control - grid mode only */}
            {!egoData && (
              <div className="flex items-center rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
                {([
                  { key: "jlpt" as LayoutMode, label: "JLPT", icon: "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" },
                  { key: "function" as LayoutMode, label: "Function", icon: "M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" },
                ]).map((mode) => (
                  <button
                    key={mode.key}
                    onClick={() => setLayoutMode(mode.key)}
                    title={`${mode.label} layout`}
                    className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      layoutMode === mode.key
                        ? "bg-[#5e81ac] text-white"
                        : "bg-gray-50 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                    }`}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mode.icon} />
                    </svg>
                    <span className="hidden sm:inline">{mode.label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* JLPT filter */}
            {!egoData && (
              <select
                aria-label="Filter by JLPT level"
                value={jlptFilter || ""}
                onChange={(e) => setJlptFilter(e.target.value || null)}
                className="text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#5e81ac]"
              >
                <option value="">All JLPT</option>
                {LEVELS_BY_LANG[lang].map((lv) => (
                  <option key={lv} value={lv}>{levelName(lv)}</option>
                ))}
              </select>
            )}

            {/* Difficulty filter */}
            {!egoData && (
              <select
                aria-label="Filter by difficulty"
                value={difficultyFilter || ""}
                onChange={(e) => setDifficultyFilter(e.target.value || null)}
                className="text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#5e81ac]"
              >
                <option value="">All Levels</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="unknown">Unknown</option>
              </select>
            )}

            {/* SRS knowledge filter */}
            {!egoData && srsPoints && (
              <select
                aria-label="Filter by SRS knowledge"
                value={srsFilter}
                onChange={(e) => setSrsFilter(e.target.value)}
                className="text-xs rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#5e81ac]"
              >
                <option value="">All Knowledge</option>
                <option value="known">Known ✓</option>
                <option value="learning">Learning</option>
                <option value="new">Not started</option>
              </select>
            )}
          </div>
        </div>

        {/* Stats bar */}
        {Object.keys(stats).length > 0 && (
          <div className="px-3 pb-2 flex gap-3 overflow-x-auto">
            {(srsCounts.known > 0 || srsCounts.learning > 0) && (
              <div
                className="flex items-center gap-1.5 min-w-fit pr-3 border-r border-gray-200 dark:border-[#4c566a]"
                title="From your SRS flashcard reviews"
              >
                <svg className="w-3.5 h-3.5 text-emerald-500 dark:text-[#a3be8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="text-xs font-medium text-gray-700 dark:text-[#d8dee9]">
                  {srsCounts.known} known
                </span>
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  · {srsCounts.learning} learning
                </span>
              </div>
            )}
            {LEVELS_BY_LANG[lang].map((level) => {
              const s = stats[level];
              if (!s) return null;
              return (
                <div key={level} className="flex items-center gap-2 min-w-fit">
                  <span className="text-xs font-medium text-gray-700 dark:text-[#d8dee9]">{level}</span>
                  <div className="w-20 h-1.5 bg-gray-200 dark:bg-[#4c566a] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 dark:bg-[#a3be8c]"
                      style={{ width: `${Math.min(s.percentage, 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-500 dark:text-[#81a1c1]">{s.studied}/{s.total}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Info banner: data source hint */}
        <div className="px-3 pb-2 flex items-center gap-1.5 text-[11px] text-gray-400 dark:text-[#81a1c1]">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>
            Click any grammar point to see its connections. <span className="text-emerald-600 dark:text-[#a3be8c]">✓</span> = known from your SRS reviews; difficulty comes from your grammar flashcards.{" "}
            <a
              href="/japanese/flashcards"
              className="text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
            >
              Review &amp; manage flashcards →
            </a>
          </span>
        </div>
      </div>

      {/* Main canvas area */}
      <div className="flex-1 flex relative">
        {/* Canvas */}
        <div className="flex-1 relative">
          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-[#5e81ac] border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-gray-500 dark:text-[#81a1c1]">Loading grammar map...</span>
              </div>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center space-y-2">
                <p className="text-sm text-red-500">{error}</p>
                <button
                  onClick={() => window.location.reload()}
                  className="text-xs text-[#5e81ac] hover:underline"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : !egoData && filteredData.nodes.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center space-y-2 max-w-sm">
                <svg className="w-12 h-12 mx-auto text-gray-300 dark:text-[#4c566a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <p className="text-sm text-gray-500 dark:text-[#81a1c1]">No grammar points found</p>
                <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                  {scopeMode === "user"
                    ? "You haven't cloned any grammar flashcards yet."
                    : "Try adjusting your filters to see more grammar points."}
                </p>
                {scopeMode === "user" && (
                  <a
                    href="/japanese/flashcards"
                    className="inline-flex items-center gap-1 mt-1 text-xs text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                    </svg>
                    Go to Flashcards to clone grammar decks →
                  </a>
                )}
              </div>
            </div>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              onPaneClick={exitFocus}
              nodeTypes={nodeTypes}
              onlyRenderVisibleElements
              fitView
              fitViewOptions={{ padding: 0.15, maxZoom: 0.9 }}
              minZoom={0.1}
              maxZoom={2}
              proOptions={{ hideAttribution: true }}
              className="bg-gray-50 dark:bg-[#2e3440]"
            >
              <Controls
                position="bottom-left"
                className="!bg-white dark:!bg-[#3b4252] !border-gray-200 dark:!border-[#4c566a] !shadow-md !rounded-lg"
              />
              {!egoData && (
                <MiniMap
                  position="bottom-right"
                  pannable
                  zoomable
                  className="!bg-white dark:!bg-[#3b4252] !border-gray-200 dark:!border-[#4c566a] !shadow-md !rounded-lg"
                  nodeColor={miniMapNodeColor}
                />
              )}
              <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#d8dee9" />
            </ReactFlow>
          )}

          {/* Edge legend - when edges are visible */}
          {(showEdges || egoData) && !loading && (
            <div className="absolute top-2 right-2 bg-white/90 dark:bg-[#3b4252]/90 backdrop-blur-sm rounded-lg border border-gray-200 dark:border-[#4c566a] p-2 shadow-sm z-10">
              <div className="text-[10px] font-semibold text-gray-500 dark:text-[#81a1c1] uppercase mb-1">Edges</div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-0.5 rounded-full bg-[#a3be8c]" />
                  <span className="text-[10px] text-gray-600 dark:text-[#d8dee9]">Same function</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-0.5 rounded-full bg-[#d08770]" />
                  <span className="text-[10px] text-gray-600 dark:text-[#d8dee9]">Same formation</span>
                </div>
                {egoData && (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <div className="w-4 h-0 border-t-2 border-dashed border-[#d08770]" />
                    <span className="text-[10px] text-gray-600 dark:text-[#d8dee9]">Other JLPT level</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Detail panel */}
        {selectedTitle && tokens.idToken && (
          <GrammarDetailPanel
            lang={lang}
            title={selectedTitle}
            idToken={tokens.idToken}
            onClose={exitFocus}
            onDifficultyChange={handleDifficultyChange}
            relatedGrammar={relatedGrammar}
            onRelatedClick={handleRelatedClick}
            srsPoint={srsPoints?.[selectedTitle] ?? null}
          />
        )}
      </div>
    </div>
  );
}
