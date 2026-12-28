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
import dagre from "dagre";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";

import KnowledgeNode from "@/components/KnowledgeNode";
import KnowledgeEdge from "@/components/KnowledgeEdge";
import VideoGroupNode from "@/components/VideoGroupNode";
import KnowledgeFilterBar from "@/components/KnowledgeFilterBar";
import NodeDetailPanel from "@/components/NodeDetailPanel";
import EdgeLegend from "@/components/EdgeLegend";
import KnowledgeSearchBox from "@/components/KnowledgeSearchBox";
import NodeContextMenu from "@/components/NodeContextMenu";
import MapComplexityToggle from "@/components/MapComplexityToggle";
import type { MapComplexity } from "@/components/MapComplexityToggle";
import KnowledgeAtlas from "@/components/KnowledgeAtlas";
import type { District } from "@/components/KnowledgeAtlas";

/* Above this many words a single node-link graph stops being readable:
   shared_kanji makes every kanji a clique, so edges grow ~n^1.9 and the
   islands percolate into one blob (35% of nodes in one component at 2k
   words, 63% at 5k). Below it the map is drawn in full, as it always was;
   above it the backend returns districts and the user opens one at a time. */
const ATLAS_THRESHOLD = 800;

/* A single district is bounded by construction - the largest kanji family
   for a 5k-word vocabulary measured 56 words - but cap it anyway so a
   pathological one can never freeze the layout. */
const DISTRICT_MAX_NODES = 300;

/* A "full neighbourhood" starts limited - hub words genuinely have hundreds
   of relatives - and the user lifts the limit from the breadcrumb. */
const EGO_DEFAULT_NEIGHBOURS = 12;

/* ─── Types ──────────────────────────────────────────────── */
interface ApiNode {
  id: string;
  word: string;
  reading: string;
  meaning: string;
  status: string;
  jlptLevel: string | null;
  kanji: string[];
  source: string[];
  videoSources: Array<{ videoUrl: string; videoTitle: string }>;
  connectionCount: number;
  sentenceCount: number;
  firstEncountered?: string | null;
}

interface ApiEdge {
  source: string;
  target: string;
  relationType: string;
  metadata: Record<string, string>;
}

interface CoverageStats {
  totalWords: number;
  knownWords: number;
  seenWords: number;
  jlptCoverage: Record<string, { known: number; total: number; percentage: number }>;
  edgeCount: number;
  recentGrowth: {
    wordsLast7Days: number;
    wordsLast30Days: number;
  };
}

/* Normalize API response to CoverageStats interface.
   Backend returns camelCase matching this interface directly. */
function mapStatsResponse(raw: any): CoverageStats {
  return {
    totalWords: raw.totalWords ?? ((raw.total_known || 0) + (raw.total_seen || 0) + (raw.total_unknown || 0)),
    knownWords: raw.knownWords ?? raw.total_known ?? 0,
    seenWords: raw.seenWords ?? raw.total_seen ?? 0,
    jlptCoverage: raw.jlptCoverage ?? raw.jlpt_coverage ?? {},
    edgeCount: raw.edgeCount ?? raw.edge_count ?? 0,
    recentGrowth: raw.recentGrowth ?? {
      wordsLast7Days: raw.recent_7d || 0,
      wordsLast30Days: raw.recent_30d || 0,
    },
  };
}

/* ─── Cluster label node (JLPT columns) - lives in graph space so it
       pans/zooms with the canvas ─────────────────────────── */
function ClusterLabelNode({ data }: { data: { label: string; count: number } }) {
  return (
    <div className="w-[180px] text-center pointer-events-none select-none">
      <span className="inline-block px-3 py-1 rounded-lg text-sm font-semibold bg-white/80 dark:bg-[#3b4252]/80 backdrop-blur-sm border border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] shadow-sm">
        {data.label} <span className="text-gray-400 dark:text-[#81a1c1] font-normal">({data.count})</span>
      </span>
    </div>
  );
}

/* ─── ReactFlow Node Types ───────────────────────────────── */
const nodeTypes = { knowledge: KnowledgeNode, videoGroup: VideoGroupNode, clusterLabel: ClusterLabelNode };
const edgeTypes = { knowledge: KnowledgeEdge };

/* ─── Edge Color Map ─────────────────────────────────────── */
const EDGE_COLORS: Record<string, string> = {
  shared_kanji: "#5e81ac",
  compound: "#81a1c1",
  synonym: "#a3be8c",
  antonym: "#bf616a",
  shared_reading: "#88c0d0",
};

/* ─── Complexity tiers: edge types shown at each level ───── */
const TIER_EDGE_TYPES: Record<MapComplexity, Set<string>> = {
  basic: new Set(["shared_kanji", "compound"]),
  standard: new Set(["shared_kanji", "compound", "synonym", "antonym", "shared_reading"]),
};

/* ─── Dagre Layout Helper ────────────────────────────────── */
type LayoutMode = "graph" | "jlpt-cluster" | "video-source";

const NODE_W = 200;
const NODE_H = 130;

function applyDagreLayout(
  nodes: any[],
  edges: any[],
  direction = "TB"
): { nodes: any[]; edges: any[] } {
  if (nodes.length === 0) return { nodes, edges };

  // ── 1. Find connected components via union-find ──────────
  const parent: Record<string, string> = {};
  function find(x: string): string {
    if (!parent[x]) parent[x] = x;
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  }
  function union(a: string, b: string) {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  nodes.forEach((n) => find(n.id));
  edges.forEach((e) => union(e.source, e.target));

  // Group nodes & edges by component
  const compNodes: Record<string, any[]> = {};
  const compEdges: Record<string, any[]> = {};
  nodes.forEach((n) => {
    const root = find(n.id);
    (compNodes[root] ??= []).push(n);
  });
  edges.forEach((e) => {
    const root = find(e.source);
    (compEdges[root] ??= []).push(e);
  });

  // Sort components: larger subgraphs first, then isolated nodes
  const compKeys = Object.keys(compNodes).sort(
    (a, b) => compNodes[b].length - compNodes[a].length
  );

  // Separate connected subgraphs from isolated single nodes
  const subgraphs: string[] = [];
  const isolatedKeys: string[] = [];
  for (const k of compKeys) {
    if (compNodes[k].length > 1) subgraphs.push(k);
    else isolatedKeys.push(k);
  }

  // ── 2. Layout each connected subgraph with dagre ─────────
  interface BBox { w: number; h: number; nodes: any[] }
  const boxes: BBox[] = [];

  for (const key of subgraphs) {
    const cNodes = compNodes[key];
    const cEdges = compEdges[key] || [];
    const g = new dagre.graphlib.Graph();

    const n = cNodes.length;
    const ranksep = n > 80 ? 80 : n > 30 ? 100 : 120;
    const nodesep = n > 80 ? 50 : n > 30 ? 65 : 80;

    g.setGraph({ rankdir: direction, ranksep, nodesep, edgesep: 20, acyclicer: "greedy", ranker: "network-simplex" });
    g.setDefaultEdgeLabel(() => ({}));

    cNodes.forEach((node: any) => g.setNode(node.id, { width: NODE_W, height: NODE_H }));
    cEdges.forEach((edge: any) => {
      const w = edge.animated ? 3 : 1;
      g.setEdge(edge.source, edge.target, { weight: w });
    });

    dagre.layout(g);

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const positioned = cNodes.map((node: any) => {
      const pos = g.node(node.id);
      const px = pos.x - NODE_W / 2;
      const py = pos.y - NODE_H / 2;
      minX = Math.min(minX, px); minY = Math.min(minY, py);
      maxX = Math.max(maxX, px + NODE_W); maxY = Math.max(maxY, py + NODE_H);
      return { ...node, position: { x: px, y: py } };
    });

    // Normalize positions to start from (0,0)
    positioned.forEach((n: any) => { n.position.x -= minX; n.position.y -= minY; });
    boxes.push({ w: maxX - minX, h: maxY - minY, nodes: positioned });
  }

  // ── 3. Isolated nodes → compact grid ─────────────────────
  if (isolatedKeys.length > 0) {
    const CELL_W = NODE_W + 24;
    const CELL_H = NODE_H + 24;
    const cols = Math.max(4, Math.ceil(Math.sqrt(isolatedKeys.length)));
    const isoNodes = isolatedKeys.map((k, idx) => {
      const node = compNodes[k][0];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return { ...node, position: { x: col * CELL_W, y: row * CELL_H } };
    });
    const gridW = Math.min(isolatedKeys.length, cols) * CELL_W;
    const gridH = Math.ceil(isolatedKeys.length / cols) * CELL_H;
    boxes.push({ w: gridW, h: gridH, nodes: isoNodes });
  }

  // ── 4. Pack boxes into rows that fill available width ────
  const GAP = 60;
  // Target a roughly square canvas
  const totalArea = boxes.reduce((sum, b) => sum + (b.w + GAP) * (b.h + GAP), 0);
  const targetW = Math.max(1200, Math.sqrt(totalArea) * 1.4);

  const allNodes: any[] = [];
  let rowX = 0, rowY = 0, rowMaxH = 0;

  for (const box of boxes) {
    // Wrap to next row if this box would exceed target width
    if (rowX > 0 && rowX + box.w > targetW) {
      rowX = 0;
      rowY += rowMaxH + GAP;
      rowMaxH = 0;
    }
    // Offset all nodes in this box
    for (const n of box.nodes) {
      allNodes.push({
        ...n,
        position: { x: n.position.x + rowX, y: n.position.y + rowY },
      });
    }
    rowX += box.w + GAP;
    rowMaxH = Math.max(rowMaxH, box.h);
  }

  return { nodes: allNodes, edges };
}

/** Concentric layout for a neighbourhood: the focus word at the centre, its
    relatives on rings around it. A dagre pass would rank a pure star into one
    enormous horizontal row, which zooms out to an illegible strip. */
function applyRadialLayout(
  nodes: any[],
  edges: any[],
  centreId: string,
): { nodes: any[]; edges: any[] } {
  const centre = nodes.find((n) => n.id === centreId);
  const ring = nodes.filter((n) => n.id !== centreId);
  if (!centre || ring.length === 0) return applyDagreLayout(nodes, edges);

  const GAP = 40;
  const SLOT = NODE_W + GAP;
  const placed: any[] = [
    { ...centre, position: { x: -NODE_W / 2, y: -NODE_H / 2 } },
  ];

  let index = 0;
  let radius = Math.max(360, SLOT * 1.6);
  while (index < ring.length) {
    // How many nodes fit on this ring without overlapping
    const capacity = Math.max(3, Math.floor((2 * Math.PI * radius) / SLOT));
    const count = Math.min(capacity, ring.length - index);
    // A partly-filled final ring looks better spread over the full circle
    const step = (2 * Math.PI) / (count === ring.length - index ? count : capacity);
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + step * i;
      const node = ring[index + i];
      placed.push({
        ...node,
        position: {
          x: Math.cos(angle) * radius - NODE_W / 2,
          y: Math.sin(angle) * radius - NODE_H / 2,
        },
      });
    }
    index += count;
    radius += NODE_H + GAP * 2;
  }

  // Shift out of negative space so the canvas fits the whole ring
  let minX = Infinity, minY = Infinity;
  for (const n of placed) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
  }
  for (const n of placed) {
    n.position = { x: n.position.x - minX, y: n.position.y - minY };
  }

  return { nodes: placed, edges };
}

/** Group nodes into JLPT-level columns with internal sub-layouts */
function applyClusterLayout(
  nodes: any[],
  edges: any[],
): { nodes: any[]; edges: any[]; groupLabels: Array<{ x: number; label: string; count: number }> } {
  const JLPT_ORDER = ["N5", "N4", "N3", "N2", "N1", null];
  const JLPT_LABELS: Record<string, string> = { N5: "N5", N4: "N4", N3: "N3", N2: "N2", N1: "N1" };
  const STATUS_ORDER: Record<string, number> = { known: 0, seen: 1, unknown: 2 };

  // Group nodes by JLPT level
  const groups: Record<string, any[]> = {};
  for (const level of JLPT_ORDER) {
    const key = level ?? "_none";
    groups[key] = nodes
      .filter((n) => (n.data?.jlptLevel ?? null) === level)
      .sort((a, b) => {
        // Sort by status (known first) then alphabetically
        const sa = STATUS_ORDER[a.data?.status] ?? 2;
        const sb = STATUS_ORDER[b.data?.status] ?? 2;
        if (sa !== sb) return sa - sb;
        return (a.data?.word || "").localeCompare(b.data?.word || "");
      });
  }

  // Only keep edges within the same JLPT column - cross-column edges
  // span the whole canvas and read as noise in this layout.
  const nodeLevel = new Map<string, string | null>(
    nodes.map((n) => [n.id, n.data?.jlptLevel ?? null])
  );
  const intraEdges = edges.filter(
    (e) => nodeLevel.get(e.source) === nodeLevel.get(e.target)
  );

  const laidOutNodes: any[] = [];
  const groupLabels: Array<{ x: number; label: string; count: number }> = [];
  let xOffset = 0;
  const COL_PAD = 100;

  for (const level of JLPT_ORDER) {
    const key = level ?? "_none";
    const group = groups[key];
    if (group.length === 0) continue;

    const label = level ? JLPT_LABELS[level] : "Other";

    // For small groups, use simple grid; for larger, use sub-dagre
    if (group.length <= 6) {
      // Simple 2-column grid
      const COLS = 2;
      const cellW = NODE_W + 20;
      const cellH = NODE_H + 30;
      const colWidth = COLS * cellW;

      groupLabels.push({ x: xOffset + colWidth / 2, label, count: group.length });

      group.forEach((node, idx) => {
        const col = idx % COLS;
        const row = Math.floor(idx / COLS);
        laidOutNodes.push({
          ...node,
          position: { x: xOffset + col * cellW, y: 60 + row * cellH },
        });
      });

      xOffset += colWidth + COL_PAD;
    } else {
      // Sub-dagre layout for this cluster
      const subG = new dagre.graphlib.Graph();
      const subRanksep = group.length > 40 ? 50 : 70;
      const subNodesep = group.length > 40 ? 25 : 40;
      subG.setGraph({ rankdir: "TB", ranksep: subRanksep, nodesep: subNodesep, edgesep: 15 });
      subG.setDefaultEdgeLabel(() => ({}));

      const groupIds = new Set(group.map((n) => n.id));
      group.forEach((node) => subG.setNode(node.id, { width: NODE_W, height: NODE_H }));

      // Add only intra-cluster edges
      intraEdges.forEach((e) => {
        if (groupIds.has(e.source) && groupIds.has(e.target)) {
          subG.setEdge(e.source, e.target);
        }
      });

      dagre.layout(subG);

      let minX = Infinity, maxX = -Infinity;
      const positioned = group.map((node) => {
        const pos = subG.node(node.id);
        const px = xOffset + pos.x - NODE_W / 2;
        const py = 60 + pos.y - NODE_H / 2;
        if (px < minX) minX = px;
        if (px + NODE_W > maxX) maxX = px + NODE_W;
        return { ...node, position: { x: px, y: py } };
      });

      const colWidth = maxX - minX;
      groupLabels.push({ x: minX + colWidth / 2, label, count: group.length });
      laidOutNodes.push(...positioned);

      xOffset = maxX + COL_PAD;
    }
  }

  return { nodes: laidOutNodes, edges: intraEdges, groupLabels };
}

/* ═══════════════════════════════════════════════════════════ */
/* Video Source Layout – group nodes by mined video            */
/* ═══════════════════════════════════════════════════════════ */
const VIDEO_HEADER_W = 260;
const VIDEO_HEADER_H = 64;

function applyVideoSourceLayout(
  nodes: any[],
  edges: any[],
  videoMap: Map<string, { url: string; title: string }[]>,
): { nodes: any[]; edges: any[]; groupLabels: Array<{ x: number; label: string; count: number }> } {
  // Assign each node to its *first* video source (or "Unmined" bucket)
  const buckets: Record<string, { title: string; url: string; nodes: any[] }> = {};
  const UNMINED_KEY = "__unmined__";
  buckets[UNMINED_KEY] = { title: "Other / Unmined", url: "", nodes: [] };

  for (const node of nodes) {
    const sources = videoMap.get(node.id) || [];
    if (sources.length === 0) {
      buckets[UNMINED_KEY].nodes.push(node);
    } else {
      const src = sources[0];
      const key = src.url || src.title || UNMINED_KEY;
      if (!buckets[key]) {
        buckets[key] = { title: src.title || "Unknown video", url: src.url, nodes: [] };
      }
      buckets[key].nodes.push(node);
    }
  }

  // Sort bucket keys: video groups by size (desc), unmined last
  const sortedKeys = Object.keys(buckets)
    .filter((k) => k !== UNMINED_KEY && buckets[k].nodes.length > 0)
    .sort((a, b) => buckets[b].nodes.length - buckets[a].nodes.length);
  if (buckets[UNMINED_KEY].nodes.length > 0) sortedKeys.push(UNMINED_KEY);

  // Build a lookup: nodeId → bucket key, so we can filter cross-group edges
  const nodeBucket = new Map<string, string>();
  for (const key of sortedKeys) {
    for (const node of buckets[key].nodes) {
      nodeBucket.set(node.id, key);
    }
  }

  // Only keep relationship edges between words in the SAME video group
  const laidOutEdges: any[] = edges.filter((e) => {
    const sb = nodeBucket.get(e.source);
    const tb = nodeBucket.get(e.target);
    return sb != null && tb != null && sb === tb;
  });
  const laidOutNodes: any[] = [];
  let xOffset = 0;
  const COL_PAD = 140;
  const HEADER_GAP = 40; // gap between header node and word grid
  let vidIdx = 0;

  for (const key of sortedKeys) {
    const bucket = buckets[key];
    const group = bucket.nodes;
    if (group.length === 0) continue;

    const isUnmined = key === UNMINED_KEY;
    const headerNodeId = `__video_header_${vidIdx++}`;

    // Determine grid columns for word nodes below the header
    const COLS = Math.min(group.length, 3);
    const cellW = NODE_W + 20;
    const cellH = NODE_H + 30;
    const gridWidth = COLS * cellW;
    const colWidth = Math.max(gridWidth, VIDEO_HEADER_W);

    // Centre the header node above the grid
    const headerX = xOffset + (colWidth - VIDEO_HEADER_W) / 2;
    const headerY = 0;

    // Push header node
    laidOutNodes.push({
      id: headerNodeId,
      type: "videoGroup",
      data: {
        title: bucket.title,
        wordCount: group.length,
        videoUrl: bucket.url || undefined,
      },
      position: { x: headerX, y: headerY },
      selectable: false,
      draggable: true,
    });

    // Words start below the header
    const wordsStartY = headerY + VIDEO_HEADER_H + HEADER_GAP;

    // Centre word grid within the column
    const gridXStart = xOffset + (colWidth - gridWidth) / 2;

    group.forEach((node, idx) => {
      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      laidOutNodes.push({
        ...node,
        position: { x: gridXStart + col * cellW, y: wordsStartY + row * cellH },
      });

      // Add a light edge from header → word (visual grouping)
      if (!isUnmined) {
        laidOutEdges.push({
          id: `vedge-${headerNodeId}-${node.id}`,
          source: headerNodeId,
          target: node.id,
          type: "default",
          style: { stroke: "#5e81ac", strokeWidth: 1, opacity: 0.25 },
          animated: false,
          selectable: false,
          interactionWidth: 0,
        });
      }
    });

    xOffset += colWidth + COL_PAD;
  }

  // No cluster labels needed - the header nodes themselves serve as labels
  return { nodes: laidOutNodes, edges: laidOutEdges, groupLabels: [] };
}

/* ═══════════════════════════════════════════════════════════ */
/* Main Page Component                                        */
/* ═══════════════════════════════════════════════════════════ */
/* Wrapper that provides ReactFlow context */
export default function KnowledgeMapPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#5e81ac] border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <ReactFlowProvider>
        <KnowledgeMapInner />
      </ReactFlowProvider>
    </Suspense>
  );
}

function KnowledgeMapInner() {
  const { user } = useUser();
  const reactFlowInstance = useReactFlow();
  const searchParams = useSearchParams();
  const lang = "jp" as const;
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const initialFocusHandled = useRef(false);
  const focusDistrictHandled = useRef(false);
  const neighborIdxRef = useRef(0); // Tracks current neighbor index for arrow-key traversal

  /* Graph state */
  const [rawNodes, setRawNodes] = useState<ApiNode[]>([]);
  const [rawEdges, setRawEdges] = useState<ApiEdge[]>([]);
  const [stats, setStats] = useState<CoverageStats | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  /* UI state */
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedWord, setSelectedWord] = useState<string | null>(null);

  /* Context menu */
  const [contextMenu, setContextMenu] = useState<{
    x: number; y: number; word: string; nodeStatus: string;
  } | null>(null);

  /* Filters */
  const [jlptLevel, setJlptLevel] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [connectedOnly, setConnectedOnly] = useState(false);
  const connectedOnlyAutoSet = useRef(false);

  /* Server-side truncation info (backend caps the node count per request) */
  const [graphMeta, setGraphMeta] = useState({ totalNodes: 0, hasMore: false });

  /* Atlas: shown instead of the canvas once the vocabulary outgrows a single
     graph. `activeDistrict` non-null means we've drilled into one. */
  const [viewMode, setViewMode] = useState<"graph" | "atlas">("graph");
  const [districts, setDistricts] = useState<District[]>([]);
  const [activeDistrict, setActiveDistrict] = useState<District | null>(null);
  const [egoExpanded, setEgoExpanded] = useState(false);

  /* Layout */
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("graph");
  const lastLayoutSig = useRef<string | null>(null);
  const selectedWordRef = useRef<string | null>(null);
  selectedWordRef.current = selectedWord;

  /* Active edge types - users toggle individual types on/off */
  const [activeEdgeTypes, setActiveEdgeTypes] = useState<Set<string>>(
    () => new Set(["shared_kanji", "compound"])
  );

  /* Complexity tier - persisted in localStorage */
  const [complexity, setComplexity] = useState<MapComplexity>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("knowledgeMapComplexity");
      if (saved === "basic" || saved === "standard") return saved;
    }
    return "basic";
  });

  /* ─── Fetch Tokens ─────────────────────────────────────── */
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  /* Persist complexity preference */
  useEffect(() => {
    localStorage.setItem("knowledgeMapComplexity", complexity);
  }, [complexity]);

  /* Sync state when complexity tier changes */
  useEffect(() => {
    if (complexity === "basic") {
      setJlptLevel(null);
      setStatusFilter(null);
      setActiveEdgeTypes(new Set(["shared_kanji", "compound"]));
    } else {
      setActiveEdgeTypes(new Set(["shared_kanji", "compound", "synonym", "antonym", "shared_reading"]));
    }
  }, [complexity]);

  /* ─── Fetch Graph Data ─────────────────────────────────── */
  useEffect(() => {
    if (!tokens.idToken) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    /* Read the deep link from the URL rather than searchParams so this effect
       doesn't re-run when a node click rewrites ?focus= via replaceState. */
    const focusParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("focus")
        : null;

    /* One request answers both questions: the backend returns a graph when
       the vocabulary still fits in one, and districts when it doesn't. Its
       payload carries the same stats the dedicated endpoint did, so there's
       no second round trip. */
    const qs = activeDistrict
      ? `?district=${encodeURIComponent(activeDistrict.id)}&maxNodes=${DISTRICT_MAX_NODES}` +
        (activeDistrict.type === "ego"
          ? `&egoLimit=${egoExpanded ? "all" : EGO_DEFAULT_NEIGHBOURS}`
          : "")
      : `?atlasThreshold=${ATLAS_THRESHOLD}&maxNodes=${ATLAS_THRESHOLD}` +
        (focusParam ? `&focusWord=${encodeURIComponent(focusParam)}` : "");

    makeAuthenticatedRequest("GET", `/f-api/v1/knowledge-graph${qs}`, tokens.idToken)
      .then((res: any) => {
        if (cancelled) return;
        const gData = res.data || res;
        let focusTarget: District | undefined;

        if (gData.mode === "atlas") {
          setViewMode("atlas");
          setDistricts(gData.districts || []);
          setRawNodes([]);
          setRawEdges([]);

          focusTarget = !focusDistrictHandled.current
            ? (gData.districts || []).find((d: District) => d.id === gData.focusDistrict)
            : undefined;
          focusDistrictHandled.current = true;
        } else {
          setViewMode("graph");
          setRawNodes(gData.nodes || []);
          setRawEdges(gData.edges || []);
        }

        setGraphMeta({
          totalNodes: gData.totalNodes || (gData.nodes || []).length,
          hasMore: Boolean(gData.hasMore),
        });
        /* A district response reports coverage for that district only - the
           header keeps showing the whole-vocabulary figures. */
        if (gData.stats && !activeDistrict) setStats(mapStatsResponse(gData.stats));

        /* A ?focus= link has to resolve to a district before its word can be
           shown, so hop straight into it and stay in the loading state until
           that second request lands. Only on the first atlas load - coming
           back to the atlas later must leave the user on the atlas. */
        if (focusTarget) {
          setActiveDistrict(focusTarget);
          return;
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Knowledge graph fetch error:", err);
          setError("Could not load your knowledge graph. Please try again.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tokens.idToken, activeDistrict, egoExpanded, lang]);

  /* ─── District navigation ──────────────────────────────── */
  const handleOpenDistrict = useCallback((d: District) => {
    setActiveDistrict(d);
    setEgoExpanded(false);
    setSelectedWord(null);
    /* A fresh, small node set - drop any view state carried over from the
       previous district so it can't hide words in this one. */
    setConnectedOnly(false);
    connectedOnlyAutoSet.current = false;
    lastLayoutSig.current = null;
  }, []);

  const handleLeaveDistrict = useCallback(() => {
    setActiveDistrict(null);
    setEgoExpanded(false);
    setSelectedWord(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("focus");
    window.history.replaceState({}, "", url.toString());
    setConnectedOnly(false);
    connectedOnlyAutoSet.current = false;
    lastLayoutSig.current = null;
  }, []);

  /** Map one word's full neighbourhood - its relatives across every district,
      not just the one currently open. */
  const handleShowNeighbourhood = useCallback((word: string) => {
    handleOpenDistrict({
      id: `ego:${word}`, type: "ego", label: word, reading: "",
      total: 0, known: 0, seen: 0, unknown: 0, preview: [],
    });
    setSelectedWord(word);
  }, [handleOpenDistrict]);

  /* ─── Auto-enable "connected only" when >100 isolated nodes ── */
  useEffect(() => {
    if (connectedOnlyAutoSet.current || rawNodes.length === 0 || rawEdges.length === 0) return;
    const connectedIds = new Set<string>();
    for (const e of rawEdges) {
      connectedIds.add(e.source);
      connectedIds.add(e.target);
    }
    const isolatedCount = rawNodes.filter((n) => !connectedIds.has(n.id)).length;
    if (isolatedCount > 100) {
      setConnectedOnly(true);
      connectedOnlyAutoSet.current = true;
    }
  }, [rawNodes, rawEdges]);

  const tier: MapComplexity = complexity;

  /* ─── Filter Logic ─────────────────────────────────────── */
  const filteredData = useMemo(() => {
    let fNodes = [...rawNodes];

    if (jlptLevel) {
      fNodes = fNodes.filter((n) => n.jlptLevel === jlptLevel);
    }
    if (statusFilter) {
      fNodes = fNodes.filter((n) => n.status === statusFilter);
    }
    const nodeIds = new Set(fNodes.map((n) => n.id));

    let fEdges = rawEdges.filter(
      (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
    );

    // Complexity tier: only show allowed edge types
    const allowedTypes = TIER_EDGE_TYPES[tier];
    fEdges = fEdges.filter((e) => allowedTypes.has(e.relationType));

    // Active edge type toggles: further filter to user-enabled types
    fEdges = fEdges.filter((e) => activeEdgeTypes.has(e.relationType));

    // Connected only: keep only nodes that have at least one visible edge
    if (connectedOnly) {
      const connectedIds = new Set<string>();
      for (const e of fEdges) {
        connectedIds.add(e.source);
        connectedIds.add(e.target);
      }
      fNodes = fNodes.filter((n) => connectedIds.has(n.id));
    }

    return { nodes: fNodes, edges: fEdges };
  }, [rawNodes, rawEdges, jlptLevel, statusFilter, tier, activeEdgeTypes, connectedOnly]);

  /* ─── Build ReactFlow Elements ─────────────────────────── */
  useEffect(() => {
    if (filteredData.nodes.length === 0) {
      setNodes([]);
      setEdges([]);
      lastLayoutSig.current = null;
      return;
    }

    const now = Date.now();
    const ONE_DAY = 24 * 60 * 60 * 1000;

    // Selection state must survive a re-layout (filter/edge-type changes
    // while a word is selected), so apply it at build time too.
    const selected = selectedWordRef.current;
    const neighbors = new Set<string>();
    if (selected) {
      for (const e of rawEdges) {
        if (e.source === selected) neighbors.add(e.target);
        else if (e.target === selected) neighbors.add(e.source);
      }
    }

    const rfNodes = filteredData.nodes.map((n) => {
      const isNew = n.firstEncountered
        ? (now - new Date(n.firstEncountered).getTime()) < ONE_DAY
        : false;
      const isSelected = !!selected && n.word === selected;
      const bright = !selected || isSelected || neighbors.has(n.word);

      return {
        id: n.id,
        type: "knowledge",
        data: {
          word: n.word,
          reading: n.reading,
          meaning: n.meaning,
          status: n.status,
          jlptLevel: n.jlptLevel,
          connectionCount: n.connectionCount,
          sentenceCount: n.sentenceCount || 0,
          isNew,
          isSelected,
        },
        style: { opacity: bright ? 1 : 0.15 },
        position: { x: 0, y: 0 },
      };
    });

    const rfEdges: any[] = filteredData.edges.map((e) => ({
      id: `e-${e.source}|${e.target}|${e.relationType}`,
      source: e.source,
      target: e.target,
      type: "knowledge",
      animated: e.relationType === "compound",
      data: {
        relationType: e.relationType,
        strength: (e as any).strength ?? 0.5,
        sharedKanji: e.metadata?.sharedKanji || "",
        lang,
      },
      style: {
        stroke: EDGE_COLORS[e.relationType] || "#81a1c1",
        opacity: !selected
          ? 0.7
          : e.source === selected || e.target === selected
            ? 0.9
            : 0.04,
      },
    }));

    if (layoutMode === "jlpt-cluster") {
      const clustered = applyClusterLayout(rfNodes, rfEdges);
      // Column labels as graph-space nodes so they pan/zoom with the canvas
      const labelNodes = clustered.groupLabels.map((cl) => ({
        id: `__cluster_label_${cl.label}`,
        type: "clusterLabel",
        data: { label: cl.label, count: cl.count },
        position: { x: cl.x - 90, y: -70 },
        selectable: false,
        draggable: false,
      }));
      setNodes([...labelNodes, ...clustered.nodes]);
      setEdges(clustered.edges);
    } else if (layoutMode === "video-source") {
      const videoMap = new Map<string, { url: string; title: string }[]>();
      for (const n of filteredData.nodes) {
        videoMap.set(
          n.id,
          (n.videoSources || []).map((v) => ({ url: v.videoUrl, title: v.videoTitle })),
        );
      }
      const grouped = applyVideoSourceLayout(rfNodes, rfEdges, videoMap);
      setNodes(grouped.nodes);
      setEdges(grouped.edges);
    } else if (activeDistrict?.type === "ego") {
      const radial = applyRadialLayout(rfNodes, rfEdges, activeDistrict.label);
      setNodes(radial.nodes);
      setEdges(radial.edges);
    } else {
      const layouted = applyDagreLayout(rfNodes, rfEdges);
      setNodes(layouted.nodes);
      setEdges(layouted.edges);
    }

    // Re-fit the viewport when the visible graph structurally changes
    // (layout mode, filters, edge toggles) - but not on a plain status edit.
    const sig = `${layoutMode}|${activeDistrict?.id ?? ""}|${filteredData.nodes.map((n) => n.id).join(",")}|${filteredData.edges.length}`;
    if (lastLayoutSig.current !== null && lastLayoutSig.current !== sig) {
      const t = setTimeout(() => {
        reactFlowInstance.fitView({
          padding: filteredData.nodes.length > 100 ? 0.1 : 0.2,
          maxZoom: filteredData.nodes.length > 200 ? 0.8 : 1.0,
          duration: 400,
        });
      }, 80);
      lastLayoutSig.current = sig;
      return () => clearTimeout(t);
    }
    lastLayoutSig.current = sig;
  }, [filteredData, layoutMode, activeDistrict, rawEdges, reactFlowInstance, setNodes, setEdges]);

  /* ─── Neighborhood focus: dim edges not touching selected node ──── */
  useEffect(() => {
    setEdges((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((e: any) => {
        if (!selectedWord) {
          // No selection: normal visibility
          return { ...e, style: { ...e.style, opacity: 0.7 } };
        }
        const connected = e.source === selectedWord || e.target === selectedWord;
        return { ...e, style: { ...e.style, opacity: connected ? 0.9 : 0.04 } };
      });
    });
  }, [selectedWord, setEdges]);

  /* ─── Neighborhood focus: dim non-neighbor nodes, ring the selection ──── */
  useEffect(() => {
    setNodes((prev) => {
      if (prev.length === 0) return prev;
      // Build neighbor set from raw edges (all edge types, not just visible)
      const neighbors = new Set<string>();
      if (selectedWord) {
        for (const e of rawEdges) {
          if (e.source === selectedWord) neighbors.add(e.target);
          else if (e.target === selectedWord) neighbors.add(e.source);
        }
      }
      return prev.map((n: any) => {
        if (n.type !== "knowledge") return n;
        const nWord = n.data?.word || n.id;
        const isSelected = !!selectedWord && nWord === selectedWord;
        const bright = !selectedWord || isSelected || neighbors.has(nWord);
        const targetOpacity = bright ? 1 : 0.15;
        if (n.style?.opacity === targetOpacity && Boolean(n.data?.isSelected) === isSelected) {
          return n;
        }
        return {
          ...n,
          style: { ...n.style, opacity: targetOpacity },
          data: { ...n.data, isSelected },
        };
      });
    });
  }, [selectedWord, rawEdges, setNodes]);

  /* ─── Handlers ─────────────────────────────────────────── */
  const handleNodeClick = useCallback((_: any, node: any) => {
    // Skip clicks on video group headers / cluster labels
    if (node.type !== "knowledge") return;
    const word = node.data?.word || node.id;
    setSelectedWord(word);
    neighborIdxRef.current = 0; // Reset traversal index
    // Update URL without full navigation
    const url = new URL(window.location.href);
    url.searchParams.set("focus", word);
    window.history.replaceState({}, "", url.toString());
  }, []);

  /** Update node status locally after a user toggles it in the detail panel */
  const handleStatusChange = useCallback((word: string, newStatus: string) => {
    setRawNodes((prev) =>
      prev.map((n) => n.word === word ? { ...n, status: newStatus } : n)
    );
  }, []);

  /** Right-click context menu on node */
  const handleNodeContextMenu = useCallback((event: any, node: any) => {
    if (node.type !== "knowledge") return;
    event.preventDefault();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      word: node.data?.word || node.id,
      nodeStatus: node.data?.status || "unknown",
    });
  }, []);

  /** Status change from context menu */
  const handleContextMenuStatusChange = useCallback(async (word: string, status: string) => {
    if (!tokens.idToken) return;
    try {
      await (makeAuthenticatedRequest(
            "POST", "/f-api/v1/user-vocabulary", tokens.idToken,
            { original: word, dictionary: word, status }
          ));
      // Other surfaces color from 12h IDB caches of known-words/lexeme-status
      notifyWordStatusWritten();
      handleStatusChange(word, status);
    } catch (e) {
      console.error("Context menu status change failed:", e);
    }
  }, [tokens.idToken, handleStatusChange, lang]);

  /** Open Word Relations page from context menu */
  const handleExploreRelations = useCallback((word: string) => {
    window.open(`/word-relations?word=${encodeURIComponent(word)}&language=Japanese`, "_blank");
  }, []);

  /** Zoom to a specific node in the graph */
  const zoomToNode = useCallback((word: string) => {
    const target = nodes.find(
      (n: any) => n.data?.word === word || n.id === word
    );
    if (target && reactFlowInstance) {
      reactFlowInstance.setCenter(
        (target as any).position.x + NODE_W / 2,
        (target as any).position.y + NODE_H / 2,
        { duration: 500, zoom: 1.4 }
      );
    }
  }, [nodes, reactFlowInstance]);

  /* ─── URL ?focus= deep-link on initial load ────────────── */
  useEffect(() => {
    if (initialFocusHandled.current) return;
    if (loading || rawNodes.length === 0) return;
    const focusWord = searchParams.get("focus");
    if (focusWord) {
      initialFocusHandled.current = true;
      setSelectedWord(focusWord);
      // Delay zoom so layout has rendered
      setTimeout(() => zoomToNode(focusWord), 400);
    }
  }, [loading, rawNodes, searchParams, zoomToNode]);

  const handlePanelWordClick = useCallback((word: string) => {
    setSelectedWord(word);
    zoomToNode(word);
  }, [zoomToNode]);

  /** Search box selection - select + zoom */
  const handleSearchSelect = useCallback((word: string) => {
    setSelectedWord(word);
    zoomToNode(word);
    // Update URL
    const url = new URL(window.location.href);
    url.searchParams.set("focus", word);
    window.history.replaceState({}, "", url.toString());
  }, [zoomToNode]);

  /** Keyboard navigation: arrow keys traverse connected nodes, Escape deselects */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't capture if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!selectedWord) {
        if (e.key === "Escape") {
          setContextMenu(null);
        }
        return;
      }

      if (e.key === "Escape") {
        setSelectedWord(null);
        const url = new URL(window.location.href);
        url.searchParams.delete("focus");
        window.history.replaceState({}, "", url.toString());
        return;
      }

      // Arrow key traversal
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        // Find all connected neighbor words (deduplicated, stable order)
        const neighborsSet = new Set<string>();
        for (const edge of rawEdges) {
          if (edge.source === selectedWord) neighborsSet.add(edge.target);
          else if (edge.target === selectedWord) neighborsSet.add(edge.source);
        }
        const neighbors = Array.from(neighborsSet).sort();

        if (neighbors.length === 0) return;

        // Use the ref to remember which neighbor index we were at
        const prev = neighborIdxRef.current;
        let nextIdx = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          nextIdx = (prev + 1) % neighbors.length;
        } else {
          nextIdx = prev > 0 ? prev - 1 : neighbors.length - 1;
        }
        neighborIdxRef.current = nextIdx;

        const nextWord = neighbors[nextIdx];
        setSelectedWord(nextWord);
        zoomToNode(nextWord);
        const url = new URL(window.location.href);
        url.searchParams.set("focus", nextWord);
        window.history.replaceState({}, "", url.toString());
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [selectedWord, rawEdges, zoomToNode]);

  /** Export visible graph canvas as PNG */
  const handleExportPng = useCallback(async () => {
    const el = document.querySelector(".react-flow") as HTMLElement | null;
    if (!el) return;
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(el, {
        backgroundColor: null,
        scale: 2,
        useCORS: true,
      });
      const link = document.createElement("a");
      link.download = `knowledge-map-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error("Export failed:", err);
    }
  }, []);



  /* ─── Main Render ──────────────────────────────────────── */
  const showingAtlas = viewMode === "atlas" && !activeDistrict;

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-gray-50 dark:bg-[#2e3440]">
      {/* Compact Toolbar: Stats summary + Search + Filters + Actions.
          Hidden on the atlas, which brings its own header and controls. */}
      {!showingAtlas && (
      <div className="flex-shrink-0 bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a] shadow-sm">
        {/* Top row: complexity toggle, search, stats, actions */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          {/* Breadcrumb back to the atlas - the only way out of a district */}
          {activeDistrict && (
            <button
              onClick={handleLeaveDistrict}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-50 dark:bg-[#434c5e] border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a] transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              All districts
            </button>
          )}
          {activeDistrict && (
            <span className="flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              {activeDistrict.type === "ego" && (
                <span className="text-xs font-normal text-gray-400 dark:text-[#81a1c1]">
                  Neighbourhood of
                </span>
              )}
              <span className={activeDistrict.type === "kanji" ? "text-xl leading-none" : ""}>
                {activeDistrict.label}
              </span>
              {activeDistrict.reading && (
                <span className="text-xs font-normal text-gray-400 dark:text-[#81a1c1]">
                  {activeDistrict.reading}
                </span>
              )}
              {activeDistrict.type === "ego" ? (
                <span className="text-xs font-normal text-gray-400 dark:text-[#81a1c1]">
                  {Math.max(rawNodes.length - 1, 0)}
                  {graphMeta.hasMore ? ` of ${Math.max(graphMeta.totalNodes - 1, 0)}` : ""} neighbours
                </span>
              ) : (
                <span className="text-xs font-normal text-gray-400 dark:text-[#81a1c1]">
                  {activeDistrict.known}/{activeDistrict.total} known
                </span>
              )}
            </span>
          )}

          {/* The rest of a hub word's neighbourhood, on request */}
          {activeDistrict?.type === "ego" && !egoExpanded && graphMeta.hasMore && !loading && (
            <button
              onClick={() => setEgoExpanded(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-300 dark:border-[#4c566a] text-indigo-600 dark:text-[#88c0d0] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
            >
              Show all {Math.max(graphMeta.totalNodes - 1, 0)}
            </button>
          )}

          {/* Complexity Toggle - graph views only */}
          <MapComplexityToggle value={complexity} onChange={setComplexity} />

          {/* Connected-only toggle - always visible for performance */}
          {!loading && rawNodes.length > 0 && (
            <button
              onClick={() => setConnectedOnly((v) => !v)}
              title={connectedOnly ? "Show all words" : "Show only connected words"}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                connectedOnly
                  ? "bg-[#5e81ac] text-white border-[#5e81ac] dark:bg-[#5e81ac] dark:text-[#eceff4] dark:border-[#5e81ac] shadow-sm"
                  : "bg-gray-50 text-gray-600 border-gray-200 dark:bg-[#434c5e] dark:text-[#d8dee9] dark:border-[#4c566a] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span className="hidden sm:inline">Connected only</span>
            </button>
          )}

          {/* Basic: minimal word count. Says "of N" whenever the canvas is
              showing less than everything, so a capped view never reads as
              the whole vocabulary. */}
          {tier === "basic" && stats && !loading && (
            <span className="text-xs text-gray-400 dark:text-[#81a1c1] whitespace-nowrap">
              {filteredData.nodes.length}
              {filteredData.nodes.length < graphMeta.totalNodes ? ` of ${graphMeta.totalNodes}` : ""} words
              {" · "}{filteredData.edges.length} connections
            </span>
          )}

          {/* Search - standard+ */}
          {tier !== "basic" && (
            <KnowledgeSearchBox nodes={rawNodes} onSelect={handleSearchSelect} />
          )}

          {/* Inline Stats - standard+ */}
          {tier !== "basic" && stats && !loading && (
            <div className="hidden md:flex items-center gap-3 text-xs text-gray-500 dark:text-[#81a1c1] border-l border-gray-200 dark:border-[#4c566a] pl-3">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span className="font-semibold text-gray-700 dark:text-[#eceff4]">{stats.knownWords}</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span className="font-medium text-gray-600 dark:text-[#d8dee9]">{stats.seenWords}</span>
              </span>
              <span className="text-gray-300 dark:text-[#4c566a]">/</span>
              <span
                className="whitespace-nowrap"
                title={graphMeta.hasMore ? `Showing the first ${rawNodes.length} of ${graphMeta.totalNodes} words - use filters to narrow down` : undefined}
              >
                {connectedOnly ? `${filteredData.nodes.length} / ` : ""}{rawNodes.length}
                {graphMeta.hasMore ? ` of ${graphMeta.totalNodes}` : ""} words
              </span>
              <span className="text-gray-300 dark:text-[#4c566a]">·</span>
              <span className="whitespace-nowrap">{filteredData.edges.length} edges</span>
              {stats.recentGrowth.wordsLast7Days > 0 && (
                <>
                  <span className="text-gray-300 dark:text-[#4c566a]">·</span>
                  <span className="text-emerald-600 dark:text-[#a3be8c] whitespace-nowrap">
                    +{stats.recentGrowth.wordsLast7Days} this week
                  </span>
                </>
              )}
            </div>
          )}

          {/* Spacer */}
          <div className="flex-1" />

          {/* JLPT mini-bars - standard+ */}
          {tier !== "basic" && stats && !loading && (
            <div className="hidden lg:flex items-center gap-1.5">
              {Object.entries(stats.jlptCoverage).map(([level, data]) => (
                <div key={level} className="flex items-center gap-1" title={`${level}: ${data.known}/${data.total} (${Math.round(data.percentage)}%)`}>
                  <span className="text-[10px] font-medium text-gray-500 dark:text-[#81a1c1]">{level}</span>
                  <div className="w-8 h-1.5 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-400 dark:bg-[#a3be8c]" style={{ width: `${Math.min(data.percentage, 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Action buttons - standard+ */}
          {tier !== "basic" && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleExportPng}
              title="Export map as PNG"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-50 dark:bg-[#434c5e] border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a] transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span className="hidden sm:inline">Export</span>
            </button>
            {/* Layout mode segmented control */}
            <div className="flex items-center rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
              {([
                { key: "graph" as LayoutMode, label: "Graph", icon: "M13 10V3L4 14h7v7l9-11h-7z" },
                { key: "jlpt-cluster" as LayoutMode, label: "JLPT", icon: "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" },
                { key: "video-source" as LayoutMode, label: "Videos", icon: "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" },
              ]).filter((mode) => true).map((mode) => (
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
          </div>
          )}
        </div>

        {/* Filter bar - standard+ */}
        {tier !== "basic" && (
          <div className="px-3 pb-2">
            <KnowledgeFilterBar
              jlptLevel={jlptLevel}
              setJlptLevel={setJlptLevel}
              hideJlpt={false}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
            />
          </div>
        )}
      </div>
      )}

      {/* Content */}
      <div className="flex-1 flex gap-0 overflow-hidden">
        {/* Graph Canvas */}
        <div className="flex-1 relative">
          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-[#88c0d0] border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  Building your knowledge graph…
                </span>
              </div>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center p-6">
                <svg className="w-12 h-12 mx-auto text-gray-300 dark:text-[#4c566a] mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
                <p className="text-sm text-gray-500 dark:text-[#81a1c1]">{error}</p>
              </div>
            </div>
          ) : showingAtlas ? (
            <KnowledgeAtlas
              districts={districts}
              totalWords={graphMeta.totalNodes}
              onOpenDistrict={handleOpenDistrict}
            />
          ) : filteredData.nodes.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center p-6 max-w-sm">
                <svg className="w-16 h-16 mx-auto text-gray-200 dark:text-[#4c566a] mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <h3 className="text-lg font-medium text-gray-700 dark:text-[#d8dee9] mb-1">
                  No words found
                </h3>
                <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  {rawNodes.length === 0
                    ? "Start mining vocabulary from YouTube, Netflix, or subtitles. Your words will appear here as an interactive graph."
                    : "No words match the current filters. Try adjusting your selection."}
                </p>
                {rawNodes.length === 0 && (
                  <a
                    href="/text-parser?type=youtube"
                    className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
                  >
                    Mine your first words
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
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
              edgeTypes={edgeTypes}
              onNodeClick={handleNodeClick}
              onNodeContextMenu={handleNodeContextMenu}
              nodeTypes={nodeTypes}
              onlyRenderVisibleElements
              fitView
              fitViewOptions={{
                padding: rawNodes.length > 100 ? 0.1 : 0.2,
                maxZoom: rawNodes.length > 200 ? 0.8 : rawNodes.length > 60 ? 1.0 : 1.2,
              }}
              minZoom={0.05}
              maxZoom={2.5}
              defaultEdgeOptions={{
                type: "default",
                style: { strokeWidth: 1.5 },
              }}
              proOptions={{ hideAttribution: true }}
              className="bg-gray-50 dark:bg-[#2e3440]"
            >
              <Controls
                position="bottom-right"
                className="!bg-white dark:!bg-[#3b4252] !border-gray-200 dark:!border-[#4c566a] !shadow-md !rounded-lg [&>button]:!bg-white dark:[&>button]:!bg-[#3b4252] [&>button]:!border-gray-200 dark:[&>button]:!border-[#4c566a] [&>button]:!text-gray-600 dark:[&>button]:!text-[#d8dee9] [&>button]:hover:!bg-gray-50 dark:[&>button]:hover:!bg-[#434c5e]"
              />
              <MiniMap
                position="bottom-right"
                nodeColor={(node: any) => {
                  const s = node.data?.status;
                  if (s === "known") return "#a3be8c";
                  if (s === "seen") return "#ebcb8b";
                  return "#81a1c1";
                }}
                nodeStrokeWidth={0}
                pannable
                zoomable
                maskColor="rgba(46, 52, 64, 0.5)"
                className="!bg-white/90 dark:!bg-[#3b4252]/90 !border-gray-200 dark:!border-[#4c566a] !rounded-lg !shadow-md"
                style={{ width: 160, height: 100 }}
              />
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={0.8}
                color="#d8dee9"
                className="dark:!bg-[#2e3440]"
              />
            </ReactFlow>
          )}

          {/* Edge Legend - standard+ (interactive toggles) */}
          {tier !== "basic" && !loading && filteredData.nodes.length > 0 && (
            <EdgeLegend
              lang={lang}
              complexity={tier}
              activeEdgeTypes={activeEdgeTypes}
              onToggleEdgeType={(key: string) => {
                setActiveEdgeTypes((prev) => {
                  const next = new Set(prev);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                });
              }}
            />
          )}
        </div>

        {/* Detail Panel */}
        {selectedWord && (
          <NodeDetailPanel
            lang={lang}
            word={selectedWord}
            token={tokens.idToken}
            onClose={() => {
              setSelectedWord(null);
              const url = new URL(window.location.href);
              url.searchParams.delete("focus");
              window.history.replaceState({}, "", url.toString());
            }}
            onWordClick={handlePanelWordClick}
            onStatusChange={handleStatusChange}
            onShowNeighbourhood={handleShowNeighbourhood}
          />
        )}
      </div>

      {/* Context Menu */}
      <NodeContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
        onViewDetails={(word) => setSelectedWord(word)}
        onChangeStatus={handleContextMenuStatusChange}
        onExploreRelations={handleExploreRelations}
        onShowNeighbourhood={handleShowNeighbourhood}
      />
    </div>
  );
}
