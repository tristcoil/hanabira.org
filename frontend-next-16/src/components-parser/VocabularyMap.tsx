
// VocabularyMap.tsx
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ReactFlow,
  useNodesState,
  useEdgesState,
  addEdge,
  Controls,
  MiniMap,
  Background,
  BackgroundVariant,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "dagre";
import CustomNode from "@/components/CustomNode";
import { DEFAULT_EDGE_COLOR, RELATION_EDGE_COLORS } from "@/utils/wordRelations";

const nodeTypes = { custom: CustomNode };

export type VocabularyMapHandle = {
  exportAsPng: (fileBaseName?: string) => Promise<void>;
};

export interface NodeWordState {
  s: number;
  leech: boolean;
}

export type VocabularyMapProps = {
  data: any;
  /** Tailwind height class for the map container */
  heightClass?: string;
  /** Called with the node's vocab data + path id when a node is clicked */
  onNodeSelect?: (nodeData: any, nodeId: string) => void;
  /** Renders a + button on leaf nodes; called with (nodeId, word) */
  onNodeExpand?: (nodeId: string, word: string) => void;
  /** Decides which leaf nodes offer expansion (e.g. skip inflected forms) */
  canExpandNode?: (word: string, relType?: string) => boolean;
  /** Node currently loading an expansion (shows a spinner on it) */
  expandingNodeId?: string | null;
  /** Quiz mode: node ids whose meaning/reading are masked */
  hiddenNodeIds?: Set<string> | null;
  /** SRS knowledge state per word (colors node borders) */
  wordStates?: Record<string, NodeWordState> | null;
};

const NODE_WIDTH = 200;
const NODE_HEIGHT = 90;

// Node ids are tree paths, not words - the LLM often repeats the same word in
// two branches and duplicate ids corrupt React Flow's state.
const buildGraph = (vocabData: any, canExpand?: (word: string, relType?: string) => boolean) => {
  const nodes: any[] = [];
  const edges: any[] = [];

  const walk = (node: any, id: string, parentId: string | null) => {
    if (!node || typeof node.word !== "string") return;
    const children = Array.isArray(node.children) ? node.children : [];
    nodes.push({
      id,
      type: "custom",
      data: {
        word: node.word,
        meaning: node.meaning,
        example: node.example,
        readings: Array.isArray(node.readings) ? node.readings : [],
        usage: node.usage,
        relType: node.relType,
        expandable: children.length === 0 && (canExpand ? canExpand(node.word, node.relType) : true),
      },
      position: { x: 0, y: 0 },
    });
    if (parentId) {
      edges.push({
        id: `edge-${parentId}-${id}`,
        source: parentId,
        target: id,
        animated: true,
        style: { stroke: (node.relType && RELATION_EDGE_COLORS[node.relType]) || DEFAULT_EDGE_COLOR },
      });
    }
    children.forEach((child: any, i: number) => walk(child, `${id}.${i}`, id));
  };

  walk(vocabData, "0", null);
  return { nodes, edges };
};

const VocabularyMap = forwardRef<VocabularyMapHandle, VocabularyMapProps>(
  ({ data, heightClass = "h-[70vh]", onNodeSelect, onNodeExpand, canExpandNode, expandingNodeId, hiddenNodeIds, wordStates }, ref) => {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const rfInstance = useRef<any>(null);
    const needsFit = useRef(false);

    // Latest callbacks, read via refs so graph rebuilds stay data-driven
    const expandRef = useRef(onNodeExpand);
    expandRef.current = onNodeExpand;
    const canExpandRef = useRef(canExpandNode);
    canExpandRef.current = canExpandNode;

    const initial = buildGraph(data, canExpandNode);
    const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
    const [dataVersion, setDataVersion] = useState(0);

    // Rebuild the graph when new data arrives (the page keeps the component
    // mounted across analyses)
    const isFirstData = useRef(true);
    useEffect(() => {
      if (isFirstData.current) {
        isFirstData.current = false;
        return;
      }
      const rebuilt = buildGraph(data, canExpandRef.current);
      needsFit.current = true;
      setNodes(rebuilt.nodes);
      setEdges(rebuilt.edges);
      setDataVersion((v) => v + 1);
    }, [data, setNodes, setEdges]);

    const onConnect = useCallback(
      (params) => setEdges((eds) => addEdge(params, eds)),
      [setEdges]
    );

    const onNodeDragStop = useCallback(
      (event, node) => {
        setNodes((nds) =>
          nds.map((n) =>
            n.id === node.id
              ? { ...n, position: { x: node.position.x, y: node.position.y } }
              : n
          )
        );
      },
      [setNodes]
    );

    const handleNodeClick = useCallback(
      (_event: any, node: any) => {
        onNodeSelect?.(node.data, node.id);
      },
      [onNodeSelect]
    );

    // Sync per-node presentation state (quiz mask, SRS colors, expand button,
    // expansion spinner) into node data without rebuilding the graph
    useEffect(() => {
      setNodes((nds) =>
        nds.map((n) => {
          const hidden = hiddenNodeIds ? hiddenNodeIds.has(n.id) : false;
          const srs = wordStates?.[n.data.word] ?? null;
          const expanding = expandingNodeId === n.id;
          const onExpand = onNodeExpand
            ? () => expandRef.current?.(n.id, n.data.word)
            : undefined;
          if (
            n.data.hidden === hidden &&
            n.data.srs === srs &&
            n.data.expanding === expanding &&
            Boolean(n.data.onExpand) === Boolean(onExpand)
          ) {
            return n;
          }
          return { ...n, data: { ...n.data, hidden, srs, expanding, onExpand } };
        })
      );
    }, [hiddenNodeIds, wordStates, expandingNodeId, onNodeExpand, setNodes, dataVersion]);

    useEffect(() => {
      const g = new dagre.graphlib.Graph();
      g.setGraph({ ranksep: 90, nodesep: 60 });
      g.setDefaultEdgeLabel(() => ({}));

      // Set nodes and edges in the Dagre graph
      nodes.forEach((node) => g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
      edges.forEach((edge) => g.setEdge(edge.source, edge.target));

      dagre.layout(g);

      // Map Dagre positions to React Flow nodes only if there are changes
      const updatedNodes = nodes.map((node) => {
        const dagreNode = g.node(node.id);
        if (
          dagreNode &&
          (node.position.x !== dagreNode.x || node.position.y !== dagreNode.y)
        ) {
          return { ...node, position: { x: dagreNode.x, y: dagreNode.y } };
        }
        return node;
      });

      // Check if positions have changed before updating
      if (
        updatedNodes.some(
          (node, index) =>
            node.position.x !== nodes[index].position.x ||
            node.position.y !== nodes[index].position.y
        )
      ) {
        setNodes(updatedNodes);
      } else if (needsFit.current) {
        // Layout settled after a data change - re-center the viewport
        needsFit.current = false;
        requestAnimationFrame(() => rfInstance.current?.fitView({ padding: 0.15 }));
      }
    }, [nodes, edges, setNodes, dataVersion]);

    useImperativeHandle(ref, () => ({
      exportAsPng: async (fileBaseName?: string) => {
        try {
          const reactFlowEl = wrapperRef.current?.querySelector(
            ".react-flow"
          ) as HTMLElement | null;
          if (!reactFlowEl) return;

          const viewportEl = reactFlowEl.querySelector(
            ".react-flow__viewport"
          ) as HTMLElement | null;
          if (!viewportEl) return;

          // Compute bounds of all nodes
          let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;
          nodes.forEach((n: any) => {
            const w = n.width ?? NODE_WIDTH;
            const h = n.height ?? NODE_HEIGHT;
            minX = Math.min(minX, n.position.x);
            minY = Math.min(minY, n.position.y);
            maxX = Math.max(maxX, n.position.x + w);
            maxY = Math.max(maxY, n.position.y + h);
          });

          const margin = 32; // px around content
          const exportWidth = Math.max(1, Math.ceil(maxX - minX + margin * 2));
          const exportHeight = Math.max(1, Math.ceil(maxY - minY + margin * 2));

          // Clone the viewport and normalize transform so content starts at (0,0)
          const cloneRoot = reactFlowEl.cloneNode(true) as HTMLElement;
          const cloneViewport = cloneRoot.querySelector(
            ".react-flow__viewport"
          ) as HTMLElement | null;
          if (cloneViewport) {
            cloneViewport.style.transformOrigin = "0 0";
            cloneViewport.style.transform = `translate(${-minX + margin}px, ${-minY + margin}px) scale(1)`;
          }

          // Create an offscreen container to render full content
          const container = document.createElement("div");
          container.style.position = "fixed";
          container.style.left = "-10000px";
          container.style.top = "0";
          container.style.width = `${exportWidth}px`;
          container.style.height = `${exportHeight}px`;
          // Use Nord dark background if dark mode is active, otherwise light
          const isDark = document.documentElement.classList.contains('dark');
          container.style.background = isDark ? "#2e3440" : "#f8fafc";
          container.appendChild(cloneRoot);
          document.body.appendChild(container);

          const html2canvas = (await import("html2canvas")).default;
          const canvas = await html2canvas(container, {
            backgroundColor: isDark ? "#2e3440" : "#f8fafc",
            scale: 2,
            logging: false,
            windowWidth: exportWidth,
            windowHeight: exportHeight,
          });
          const dataUrl = canvas.toDataURL("image/png");

          // Cleanup temp container
          document.body.removeChild(container);

          // Download
          const link = document.createElement("a");
          link.href = dataUrl;
          link.download = `${fileBaseName || "vocabulary-map"}-${Date.now()}.png`;
          link.click();
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error("Export failed:", e);
        }
      },
    }));

    return (
      <div ref={wrapperRef} className={`w-full ${heightClass}`}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStop={onNodeDragStop}
          onNodeClick={handleNodeClick}
          onInit={(instance) => {
            rfInstance.current = instance;
          }}
          nodeTypes={nodeTypes}
          fitView
          className="bg-gray-50 dark:bg-[#2e3440] w-full min-w-0"
        >
          <MiniMap className="dark:bg-[#3b4252]" />
          <Controls className="dark:bg-[#3b4252] dark:border-[#4c566a]" />
          <Background variant={BackgroundVariant.Dots} gap={12} size={1} className="dark:opacity-30" />
        </ReactFlow>
      </div>
    );
  }
);

VocabularyMap.displayName = "VocabularyMap";

export default VocabularyMap;
