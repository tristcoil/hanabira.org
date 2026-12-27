// Shared types, endpoint map and tolerant response parsing for the
// word-relations vocabulary maps (/word-relations).

export interface VocabNode {
  word: string;
  meaning?: string;
  example?: string;
  readings: string[];
  usage?: string;
  children: VocabNode[];
  /** Relation-type id of the branch this node belongs to (layered "all" view) */
  relType?: string;
}

export interface WordRelationType {
  /** Stable identifier (kept from the original radio values) */
  id: string;
  /** Student-friendly label */
  label: string;
  /** llm-api endpoint */
  endpoint: string;
}

// "idioms" points at idioms-hierarchy: the plain /idioms endpoint returns
// Markdown for text-passage analysis and cannot feed the map.
export const WORD_RELATION_TYPES: WordRelationType[] = [
  { id: "verb conjugation", label: "Verb conjugation", endpoint: "/llm-api/v1/verb-conjugation" },
  { id: "word similarity", label: "Word similarity", endpoint: "/llm-api/v1/word-similarity" },
  { id: "synonyms", label: "Synonyms", endpoint: "/llm-api/v1/synonyms" },
  { id: "antonyms", label: "Antonyms", endpoint: "/llm-api/v1/antonyms" },
  { id: "hypernyms", label: "Hypernyms (broader)", endpoint: "/llm-api/v1/hypernyms" },
  { id: "hyponyms", label: "Hyponyms (narrower)", endpoint: "/llm-api/v1/hyponyms" },
  { id: "collocations", label: "Collocations", endpoint: "/llm-api/v1/collocations" },
  { id: "part of speech", label: "Part of speech", endpoint: "/llm-api/v1/part-of-speech" },
  { id: "idioms", label: "Idioms", endpoint: "/llm-api/v1/idioms-hierarchy" },
  { id: "pronounciation/kanji similarity", label: "Sound / kanji look-alikes", endpoint: "/llm-api/v1/pronounciation-similarity" },
];

/** Analysis types fully covered by the pre-generated (instant, quota-free) library */
export const INSTANT_TYPE_IDS = new Set(["verb conjugation", "synonyms", "antonyms", "idioms"]);

export const getRelationType = (id: string): WordRelationType =>
  WORD_RELATION_TYPES.find((t) => t.id === id) ?? WORD_RELATION_TYPES[0];

/** Pseudo-type id for the layered "all relations" view */
export const ALL_RELATIONS_ID = "all";

/** The relation layers fetched for the "all" view + their edge colors (Nord) */
export const RELATION_EDGE_COLORS: Record<string, string> = {
  "verb conjugation": "#5e81ac",
  synonyms: "#a3be8c",
  antonyms: "#bf616a",
  idioms: "#b48ead",
};

export const DEFAULT_EDGE_COLOR = "#88c0d0";

// ---------------------------------------------------------------------------
// Tree helpers - node ids are dot-paths ("0", "0.2", "0.2.1") matching the ids
// VocabularyMap generates, so page-level state can address graph nodes.

export function walkTree(node: VocabNode, cb: (node: VocabNode, id: string) => void, id = "0"): void {
  cb(node, id);
  node.children?.forEach((child, i) => walkTree(child, cb, `${id}.${i}`));
}

export function collectTreeWords(root: VocabNode): string[] {
  const words: string[] = [];
  walkTree(root, (n) => words.push(n.word));
  return Array.from(new Set(words));
}

export function findNodeByPath(root: VocabNode, id: string): VocabNode | null {
  const parts = id.split(".").slice(1).map(Number);
  let node: VocabNode | undefined = root;
  for (const idx of parts) {
    node = node?.children?.[idx];
    if (!node) return null;
  }
  return node ?? null;
}

/** Immutably append children to the node at `id`, cloning along the path. */
export function graftChildren(root: VocabNode, id: string, children: VocabNode[]): VocabNode {
  const parts = id.split(".").slice(1).map(Number);
  const clone = (node: VocabNode, depth: number): VocabNode => {
    if (depth === parts.length) {
      return { ...node, children: [...(node.children ?? []), ...children] };
    }
    const idx = parts[depth];
    return {
      ...node,
      children: (node.children ?? []).map((c, i) => (i === idx ? clone(c, depth + 1) : c)),
    };
  };
  return clone(root, 0);
}

/** Recursively tag a subtree with a relation-type id (layered view edges). */
export function annotateRelType(node: VocabNode, relType: string): VocabNode {
  return {
    ...node,
    relType,
    children: (node.children ?? []).map((c) => annotateRelType(c, relType)),
  };
}

const stripFences = (s: string) => s.replace(/```json/gi, "").replace(/```/g, "").trim();

// Older cached responses were JS object literals (unquoted keys). Quote bare
// keys and drop trailing commas so JSON.parse can take them.
const repairLooseJson = (s: string) =>
  s
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
    .replace(/,\s*([}\]])/g, "$1");

const normalizeNode = (node: unknown): VocabNode | null => {
  if (!node || typeof node !== "object") return null;
  const n = node as Record<string, unknown>;
  if (typeof n.word !== "string" || !n.word) return null;
  const children = Array.isArray(n.children)
    ? (n.children.map(normalizeNode).filter(Boolean) as VocabNode[])
    : [];
  return {
    word: n.word,
    meaning: typeof n.meaning === "string" ? n.meaning : undefined,
    example: typeof n.example === "string" ? n.example : undefined,
    readings: Array.isArray(n.readings) ? n.readings.filter((r): r is string => typeof r === "string") : [],
    usage: typeof n.usage === "string" ? n.usage : undefined,
    children,
  };
};

export interface ParsedHierarchy {
  tree: VocabNode | null;
  error: string | null;
  raw: string;
}

/**
 * Extract and parse the hierarchical JSON from an llm-api response.
 * Tries strict JSON first, then repairs legacy loose-JSON output.
 */
export function parseHierarchyResponse(apiResponse: unknown): ParsedHierarchy {
  const resp = apiResponse as { choices?: { message?: { content?: string } }[]; text?: string } | null;
  const content = resp?.choices?.[0]?.message?.content ?? resp?.text ?? "";
  const raw = typeof content === "string" ? stripFences(content) : "";
  if (!raw) {
    return { tree: null, error: "The AI service returned an empty response.", raw: "" };
  }
  for (const candidate of [raw, repairLooseJson(raw)]) {
    try {
      const parsed = JSON.parse(candidate);
      let tree = normalizeNode(parsed);
      // response_format json_object can wrap the tree in a single-key object
      if (!tree && parsed && typeof parsed === "object") {
        const values = Object.values(parsed as Record<string, unknown>);
        if (values.length === 1) tree = normalizeNode(values[0]);
      }
      if (tree) return { tree, error: null, raw };
      return { tree: null, error: "The AI response is valid JSON but not a word hierarchy.", raw };
    } catch {
      // try the repaired candidate next
    }
  }
  return { tree: null, error: "The AI returned a malformed map that could not be parsed.", raw };
}
