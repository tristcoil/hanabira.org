/**
 * The learning journal's two copies: the account's (GET/POST
 * /f-api/v1/motivation-form) and this browser's draft. A draft is stamped
 * with the account that wrote it (lib/userScopedStorage) under that
 * account's own key, so on a shared browser one learner's answers are never
 * shown to, or pushed into, the next learner's account. Answers written here
 * and not yet saved are never replaced by an older account copy.
 */

export interface JournalDraft {
  fields: Record<string, string>;
  /** When this browser last changed an answer (ms). */
  editedAt: number;
  /** The account holds exactly these answers. */
  synced: boolean;
  /** The account copy's updated_at (ms) this draft was last in step with. */
  base: number | null;
}

export interface ServerJournal {
  fields: Record<string, string>;
  /** Null when the account has no journal yet. */
  updatedAt: number | null;
}

/** This account's draft key. The anonymous journal keeps the old unstamped "motivationForm". */
export function journalDraftKey(sub: string): string {
  return `motivationForm:${sub}`;
}

export const ANONYMOUS_JOURNAL_KEY = "motivationForm";

/** Answers as strings only; anything else is dropped. */
export function parseJournalFields(raw: unknown): Record<string, string> {
  const fields: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fields;
  for (const [key, value] of Object.entries(raw)) if (typeof value === "string") fields[key] = value;
  return fields;
}

/** An ISO time from flask, which omits the offset for UTC (naive datetimes): read those as UTC. */
export function parseServerTime(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(value);
  const at = Date.parse(hasZone ? value : `${value}Z`);
  return Number.isFinite(at) ? at : null;
}

export function parseServerJournal(raw: unknown): ServerJournal | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as { fields?: unknown; updated_at?: unknown };
  if (r.fields !== undefined && (typeof r.fields !== "object" || r.fields === null || Array.isArray(r.fields))) return null;
  return { fields: parseJournalFields(r.fields), updatedAt: parseServerTime(r.updated_at) };
}

export function parseDraft(raw: unknown): JournalDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.editedAt !== "number" || !Number.isFinite(r.editedAt)) return null;
  return {
    fields: parseJournalFields(r.fields),
    editedAt: r.editedAt,
    synced: r.synced === true,
    base: typeof r.base === "number" && Number.isFinite(r.base) ? r.base : null,
  };
}

/**
 * Which copy to show once the account copy arrives. "local" means this
 * browser's answers stay and are sent up; "server" means the account copy
 * replaces them. Local wins when the learner typed while it loaded, or when
 * the draft holds unsaved answers and the account copy is not newer: nobody
 * saved since the draft's base, or (another device saved meanwhile) the
 * draft was edited later.
 */
export function chooseJournalCopy(local: JournalDraft | null, server: ServerJournal, typedWhileLoading: boolean): "local" | "server" {
  if (typedWhileLoading && local) return "local";
  if (!local || local.synced) return "server";
  if (server.updatedAt === null) return "local";
  if (local.base !== null && server.updatedAt <= local.base) return "local";
  return local.editedAt > server.updatedAt ? "local" : "server";
}

/** How many of `keys` hold an answer. */
export function answeredCount(fields: Record<string, string>, keys: readonly string[]): number {
  return keys.filter((key) => (fields[key] ?? "").trim().length > 0).length;
}
