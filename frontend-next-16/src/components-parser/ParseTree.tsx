// ---------------------- Enhanced Parse Tree Component ------------------------- //

import { FuriganaText } from "@/components/grammar-quiz/furigana";
import React, { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import {
  MagnifyingGlassPlusIcon,
  MagnifyingGlassMinusIcon,
  ArrowsPointingOutIcon,
  ArrowDownTrayIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

interface TreeNode {
  type?: string;
  value: string;
  translation?: string;
  children?: TreeNode[];
}

interface ParseTreeProps {
  data: TreeNode;
  onExport?: () => void;
  darkMode?: boolean;
  /** Japanese sentence: the node details show the word with furigana (the SVG labels cannot carry ruby). */
  japanese?: boolean;
}

type NodeDetails = { type?: string; value?: string; translation?: string };

// SVG coordinate space - the viewBox the whole tree is drawn into.
const VBW = 1200;
const VBH = 800;

const ParseTree: React.FC<ParseTreeProps> = ({ data, onExport, darkMode = false, japanese = false }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const fitRef = useRef<d3.ZoomTransform | null>(null);

  const [selected, setSelected] = useState<NodeDetails | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Export only the tree drawing (controls are siblings, so excluded)
  const handleExport = async () => {
    if (!exportRef.current) return;
    setIsExporting(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(exportRef.current, {
        backgroundColor: darkMode ? "#3b4252" : "#f8fafc",
        scale: 2,
        logging: false,
      });
      canvas.toBlob((blob) => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `grammar-tree-${Date.now()}.png`;
          link.click();
          URL.revokeObjectURL(url);
        }
      });
      if (onExport) onExport();
    } catch (error) {
      console.error("Export failed:", error);
    } finally {
      setIsExporting(false);
    }
  };

  // Zoom controls
  const zoomBy = (factor: number) => {
    if (!svgRef.current || !zoomRef.current) return;
    d3.select(svgRef.current).transition().duration(250).call(zoomRef.current.scaleBy, factor);
  };
  const fitView = () => {
    if (!svgRef.current || !zoomRef.current || !fitRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(300)
      .call(zoomRef.current.transform, fitRef.current);
  };

  useEffect(() => {
    // Reset any prior selection for the fresh tree
    setSelected(null);

    const margin = { top: 20, right: 120, bottom: 20, left: 200 };
    const width = VBW - margin.right - margin.left;
    const height = VBH - margin.top - margin.bottom;

    const svgSel = d3
      .select(svgRef.current)
      .attr("viewBox", `0 0 ${VBW} ${VBH}`)
      .attr("preserveAspectRatio", "xMidYMid meet")
      .attr("width", "100%")
      .attr("height", "100%")
      .style("font", "12px 'Inter', sans-serif");

    svgSel.selectAll("*").remove();
    const g = svgSel.append("g");

    const treeLayout = d3.tree<TreeNode>().size([height, width / 1.5]);
    const root = d3.hierarchy<TreeNode>(data);
    treeLayout(root);

    // Base fill for a node depending on its role
    const baseFill = (d: d3.HierarchyNode<TreeNode>) =>
      d.depth === 0
        ? darkMode
          ? "#88c0d0"
          : "#3b82f6"
        : d.children
          ? darkMode
            ? "#81a1c1"
            : "#06b6d4"
          : darkMode
            ? "#a3be8c"
            : "#10b981";

    const accent = darkMode ? "#ebcb8b" : "#f59e0b";
    const baseText = darkMode ? "#eceff4" : "#1e293b";

    // Links (branches)
    g.selectAll(".link")
      .data(root.links())
      .enter()
      .append("path")
      .attr("class", "link")
      .attr(
        "d",
        d3
          .linkHorizontal<
            d3.HierarchyLink<TreeNode>,
            d3.HierarchyPointNode<TreeNode>
          >()
          .x((d) => d.y * 0.8)
          .y((d) => d.x)
      )
      .attr("stroke", (d) => {
        const colors = darkMode
          ? ["#88c0d0", "#81a1c1", "#5e81ac", "#8fbcbb"]
          : ["#3b82f6", "#06b6d4", "#14b8a6", "#10b981"];
        return colors[Math.min(d.target.depth, colors.length - 1)];
      })
      .attr("stroke-width", 2)
      .attr("fill", "none")
      .attr("stroke-opacity", 0.4)
      .attr("stroke-linecap", "round");

    // Glow filter for emphasis
    const defs = svgSel.append("defs");
    const filter = defs.append("filter").attr("id", "glow");
    filter.append("feGaussianBlur").attr("stdDeviation", "3").attr("result", "coloredBlur");
    const feMerge = filter.append("feMerge");
    feMerge.append("feMergeNode").attr("in", "coloredBlur");
    feMerge.append("feMergeNode").attr("in", "SourceGraphic");

    // Track the persistently selected node element
    let selectedEl: SVGGElement | null = null;

    const emphasize = (el: SVGGElement) => {
      d3.select(el).select("circle").transition().duration(150).attr("r", 12).attr("fill", accent).attr("filter", "url(#glow)");
      d3.select(el).selectAll<SVGTextElement, unknown>("text.nv").transition().duration(150).style("font-weight", "700").style("fill", accent);
    };
    const restore = (el: SVGGElement, d: d3.HierarchyNode<TreeNode>) => {
      d3.select(el).select("circle").transition().duration(150).attr("r", 8).attr("fill", baseFill(d)).attr("filter", null);
      d3.select(el).selectAll<SVGTextElement, unknown>("text.nv").transition().duration(150).style("font-weight", "500").style("fill", baseText);
    };

    // Nodes
    const node = g
      .selectAll<SVGGElement, d3.HierarchyNode<TreeNode>>(".node")
      .data(root.descendants())
      .enter()
      .append("g")
      .attr("class", "node")
      .attr("transform", (d) => `translate(${d.y * 0.8},${d.x})`)
      .style("cursor", "pointer")
      .on("mouseover", function (event, d) {
        if (this !== selectedEl) emphasize(this);
      })
      .on("mouseout", function (event, d) {
        if (this !== selectedEl) restore(this, d);
      })
      .on("click", function (event, d) {
        event.stopPropagation();
        if (selectedEl && selectedEl !== this) {
          const prev = d3.select<SVGGElement, d3.HierarchyNode<TreeNode>>(selectedEl).datum();
          restore(selectedEl, prev);
        }
        emphasize(this);
        selectedEl = this;
        const { children, ...nodeData } = d.data;
        setSelected(nodeData);
      });

    node
      .append("circle")
      .attr("r", 8)
      .attr("fill", (d) => baseFill(d))
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 2.5)
      .style("filter", "drop-shadow(0 2px 4px rgba(0,0,0,0.1))");

    // Small glyph inside each node - use SVG shapes for pixel-perfect centering
    node.each(function (d) {
      const sel = d3.select(this);
      if (d.children) {
        // Diamond for branch nodes
        sel.append("rect")
          .attr("x", -3.5).attr("y", -3.5)
          .attr("width", 7).attr("height", 7)
          .attr("transform", "rotate(45)")
          .attr("fill", "#ffffff")
          .attr("pointer-events", "none");
      } else {
        // Filled circle for leaf nodes
        sel.append("circle")
          .attr("r", 3)
          .attr("fill", "#ffffff")
          .attr("pointer-events", "none");
      }
    });

    // Word label
    node
      .append("text")
      .attr("class", "nv")
      .attr("dy", (d) => (d.children ? "-1.5em" : ".35em"))
      .attr("x", (d) => (d.children ? -12 : 12))
      .attr("text-anchor", (d) => (d.children ? "end" : "start"))
      .text((d) => (d.depth === 0 ? "" : `${d.data.value}`))
      .attr("font-size", "13px")
      .attr("font-family", "'Inter', sans-serif")
      .style("fill", baseText)
      .style("font-weight", "500")
      .style("pointer-events", "none");

    // Translation label
    node
      .append("text")
      .attr("class", "nt")
      .attr("dy", (d) => (d.children ? "-.5em" : "1.5em"))
      .attr("x", (d) => (d.children ? -12 : 12))
      .attr("text-anchor", (d) => (d.children ? "end" : "start"))
      .text((d) => (d.depth === 0 ? "" : d.data.translation ? `(${d.data.translation})` : ""))
      .attr("font-size", "11px")
      .attr("font-family", "'Inter', sans-serif")
      .style("fill", darkMode ? "#81a1c1" : "#64748b")
      .style("font-style", "italic")
      .style("pointer-events", "none");

    // Zoom + pan (wheel, drag, and touch pinch)
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
      });
    zoomRef.current = zoom;
    svgSel.call(zoom);
    // Clear selection when tapping empty canvas
    svgSel.on("click", () => {
      if (selectedEl) {
        const prev = d3.select<SVGGElement, d3.HierarchyNode<TreeNode>>(selectedEl).datum();
        restore(selectedEl, prev);
        selectedEl = null;
      }
      setSelected(null);
    });

    // Fit the whole tree into view on load
    try {
      const bbox = (g.node() as SVGGElement).getBBox();
      if (bbox.width && bbox.height) {
        const scale = Math.max(0.1, Math.min(4, Math.min(VBW / bbox.width, VBH / bbox.height) * 0.9));
        const tx = VBW / 2 - scale * (bbox.x + bbox.width / 2);
        const ty = VBH / 2 - scale * (bbox.y + bbox.height / 2);
        const t = d3.zoomIdentity.translate(tx, ty).scale(scale);
        fitRef.current = t;
        svgSel.call(zoom.transform, t);
      }
    } catch {
      /* getBBox can fail if not yet laid out - ignore */
    }
  }, [data, darkMode]);

  const ctrlBtn = darkMode
    ? "bg-[#3b4252]/90 hover:bg-[#434c5e] border-[#4c566a] text-[#d8dee9] hover:text-[#88c0d0]"
    : "bg-white/90 hover:bg-white border-slate-200 text-slate-600 hover:text-blue-600";

  const detailFields: { label: string; key: keyof NodeDetails }[] = [
    { label: "Type", key: "type" },
    { label: "Word", key: "value" },
    { label: "Meaning", key: "translation" },
  ];

  const DetailBody = () => (
    <div className="space-y-3">
      {detailFields.map(({ label, key }) => {
        const value = selected?.[key];
        if (!value) return null;
        return (
          <div key={key} className="flex items-start gap-2">
            <span
              className={`text-[11px] font-semibold uppercase tracking-wide flex-shrink-0 w-16 ${
                darkMode ? "text-[#a3be8c]" : "text-emerald-600"
              }`}
            >
              {label}
            </span>
            <p className={`text-sm break-words leading-snug flex-1 ${darkMode ? "text-[#d8dee9]" : "text-slate-700"}`}>
              {japanese && key === "value" ? <FuriganaText text={value} /> : value}
            </p>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="w-full">
      <div className="lg:flex lg:gap-4">
        {/* Tree canvas */}
        <div
          className={`relative flex-1 rounded-2xl border shadow-sm overflow-hidden h-[55vh] min-h-[360px] lg:h-[62vh] ${
            darkMode ? "bg-[#3b4252] border-[#4c566a]" : "bg-white border-slate-200"
          }`}
        >
          <div ref={exportRef} className="absolute inset-0">
            <svg ref={svgRef} className="w-full h-full" style={{ touchAction: "none" }} />
          </div>

          {/* Interaction hint */}
          <div
            className={`absolute top-3 left-3 text-[11px] font-medium px-2.5 py-1 rounded-full pointer-events-none ${
              darkMode ? "bg-[#2e3440]/80 text-[#81a1c1]" : "bg-white/80 text-slate-500"
            }`}
          >
            Tap a node · pinch / scroll to zoom
          </div>

          {/* Zoom controls */}
          <div className="absolute bottom-3 right-3 flex flex-col gap-2">
            <button type="button" onClick={fitView} title="Fit to screen" className={`p-2 rounded-lg border shadow-sm transition-colors ${ctrlBtn}`}>
              <ArrowsPointingOutIcon className="w-5 h-5" />
            </button>
            <button type="button" onClick={() => zoomBy(1.3)} title="Zoom in" className={`p-2 rounded-lg border shadow-sm transition-colors ${ctrlBtn}`}>
              <MagnifyingGlassPlusIcon className="w-5 h-5" />
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.3)} title="Zoom out" className={`p-2 rounded-lg border shadow-sm transition-colors ${ctrlBtn}`}>
              <MagnifyingGlassMinusIcon className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting}
              title="Export as image"
              className={`p-2 rounded-lg border shadow-sm transition-colors ${ctrlBtn} disabled:opacity-50`}
            >
              {isExporting ? (
                <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              ) : (
                <ArrowDownTrayIcon className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop details panel */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:w-72 rounded-2xl border shadow-sm p-4 ${
            darkMode ? "bg-[#3b4252] border-[#4c566a]" : "bg-white border-slate-200"
          }`}
        >
          <h3 className={`text-sm font-semibold mb-3 ${darkMode ? "text-[#eceff4]" : "text-slate-800"}`}>Node details</h3>
          {selected ? (
            <DetailBody />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <svg className={`w-8 h-8 mb-2 ${darkMode ? "text-[#4c566a]" : "text-slate-300"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5" />
              </svg>
              <p className={`text-xs italic ${darkMode ? "text-[#616e88]" : "text-slate-400"}`}>Tap a node to inspect it</p>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile bottom sheet */}
      {selected && (
        <div
          className={`lg:hidden fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t shadow-2xl p-5 pb-7 animate-fadeIn ${
            darkMode ? "bg-[#3b4252] border-[#4c566a]" : "bg-white border-slate-200"
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className={`text-sm font-semibold ${darkMode ? "text-[#eceff4]" : "text-slate-800"}`}>Node details</h3>
            <button
              type="button"
              onClick={() => setSelected(null)}
              title="Close"
              className={darkMode ? "text-[#81a1c1] hover:text-[#d8dee9]" : "text-slate-400 hover:text-slate-600"}
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
          <DetailBody />
        </div>
      )}
    </div>
  );
};

export default ParseTree;
