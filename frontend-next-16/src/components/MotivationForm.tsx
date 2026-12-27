'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { makeAuthenticatedRequest } from '@/utils/api';
import { readOwned, writeOwned } from '@/lib/userScopedStorage';
import {
  ANONYMOUS_JOURNAL_KEY,
  answeredCount,
  chooseJournalCopy,
  journalDraftKey,
  parseDraft,
  parseJournalFields,
  parseServerJournal,
  parseServerTime,
  type JournalDraft,
} from '@/features/dashboard/account/journalSync';

// --- Field configuration ---
// Prompts name no language.

interface Field {
  key: string;
  label: string;
  placeholder: string;
  type: 'text' | 'textarea';
  category: 'essentials' | 'planning' | 'reflection';
}

const fields: Field[] = [
  // Essentials
  {
    key: 'minimalEffort',
    label: 'Minimal daily effort',
    placeholder: 'What is the absolute minimal effort you will do daily?',
    type: 'textarea',
    category: 'essentials',
  },
  {
    key: 'personalVision',
    label: 'Personal vision',
    placeholder: 'Describe your ideal future where you are fluent. How does this skill enhance your life?',
    type: 'textarea',
    category: 'essentials',
  },
  {
    key: 'coreMotivations',
    label: 'Core motivations',
    placeholder: 'Why does learning this language matter to you? What values or passions does it fulfill?',
    type: 'textarea',
    category: 'essentials',
  },
  {
    key: 'specificGoals',
    label: 'Specific goals',
    placeholder: 'Short-term and long-term goals (e.g. pass a proficiency exam, travel, follow shows without subtitles)',
    type: 'textarea',
    category: 'essentials',
  },
  // Planning
  {
    key: 'dailyCommitment',
    label: 'Daily commitment',
    placeholder: 'How much time each day? What activities will you focus on?',
    type: 'text',
    category: 'planning',
  },
  {
    key: 'actionPlan',
    label: 'Action plan',
    placeholder: 'Steps to achieve your goals. What resources will you use?',
    type: 'textarea',
    category: 'planning',
  },
  {
    key: 'anticipatedObstacles',
    label: 'Anticipated obstacles',
    placeholder: 'What challenges might you face? How will you overcome them?',
    type: 'textarea',
    category: 'planning',
  },
  {
    key: 'accountabilityPartner',
    label: 'Accountability partner',
    placeholder: 'Someone who can support and hold you accountable',
    type: 'text',
    category: 'planning',
  },
  {
    key: 'habitFormationGoals',
    label: 'Habit formation',
    placeholder: 'New habits to support learning (e.g., study every morning, use flashcards on commute)',
    type: 'textarea',
    category: 'planning',
  },
  // Reflection
  {
    key: 'progressMilestones',
    label: 'Progress milestones',
    placeholder: 'What milestones will you celebrate? How will you reward yourself?',
    type: 'textarea',
    category: 'reflection',
  },
  {
    key: 'consequencesOfInaction',
    label: 'Consequences of inaction',
    placeholder: "What happens if you don't commit to your learning goals?",
    type: 'textarea',
    category: 'reflection',
  },
  {
    key: 'dailyReflectionJournal',
    label: 'Daily reflection',
    placeholder: "Reflect on today's learning. What did you accomplish? What can you improve?",
    type: 'textarea',
    category: 'reflection',
  },
  {
    key: 'stayingFit',
    label: 'Fitness and wellbeing',
    placeholder: 'Fitness, health and diet habits to give you more energy to learn',
    type: 'textarea',
    category: 'reflection',
  },
];

const FIELD_KEYS = fields.map((f) => f.key);

const categoryLabels: Record<Field['category'], string> = {
  essentials: 'Essentials',
  planning: 'Planning and habits',
  reflection: 'Reflection and growth',
};

const ENDPOINT = '/f-api/v1/motivation-form';
const SAVE_DELAY_MS = 1000;

// --- Sync ---

export type JournalStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'error' | 'offline';

/**
 * Who is writing: undefined while sign-in is still being checked (nothing is
 * shown yet), null when signed out (the journal lives in this browser only),
 * or the account (its token may still be on its way).
 */
export type JournalAccount = { sub: string; idToken: string } | null | undefined;

export interface LearningJournal {
  fields: Record<string, string>;
  answered: number;
  total: number;
  /** Sign-in is known, so answers have a place to go. */
  ready: boolean;
  signedIn: boolean;
  status: JournalStatus;
  setField: (key: string, value: string) => void;
  /** Ask for the account copy again (after "couldn't reach"). */
  retry: () => void;
}

function readAnonymous(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(ANONYMOUS_JOURNAL_KEY);
    return raw ? parseJournalFields(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

function writeAnonymous(value: Record<string, string>): void {
  try {
    window.localStorage.setItem(ANONYMOUS_JOURNAL_KEY, JSON.stringify(value));
  } catch {
    // storage full or blocked: the answers stay on screen for this visit
  }
}

/**
 * The journal's answers and their sync. Signed in, this browser keeps a draft
 * stamped with the account (so a shared browser never shows or sends another
 * learner's answers), every change is saved to the account a second later,
 * and answers that never reached the account are sent up rather than
 * replaced by an older account copy (journalSync.chooseJournalCopy).
 */
export function useLearningJournal(account: JournalAccount): LearningJournal {
  const known = account !== undefined;
  const sub = account?.sub ?? '';
  const token = account?.idToken ?? '';
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<JournalStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const fieldsRef = useRef<Record<string, string>>({});
  const draftRef = useRef<JournalDraft | null>(null);
  // counts edits: a change between asking for the account copy and receiving it means "typed while loading"
  const editSeq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const storeDraft = useCallback(
    (draft: JournalDraft) => {
      draftRef.current = draft;
      if (sub) writeOwned(journalDraftKey(sub), sub, draft);
    },
    [sub],
  );

  const save = useCallback(async () => {
    const draft = draftRef.current;
    if (!sub || !token || !draft) return;
    const seq = editSeq.current;
    if (alive.current) setStatus('saving');
    try {
      const res = await makeAuthenticatedRequest('POST', ENDPOINT, token, { fields: draft.fields });
      const base = parseServerTime((res as { updated_at?: unknown } | null)?.updated_at) ?? Date.now();
      const latest = draftRef.current ?? draft;
      // answers typed while this save was on its way are still unsaved: their own save follows
      storeDraft({ ...latest, synced: editSeq.current === seq, base });
      if (alive.current && editSeq.current === seq) setStatus('saved');
    } catch {
      if (alive.current) setStatus('error');
    }
  }, [sub, token, storeDraft]);

  // Sign-in known: show this browser's copy, then reconcile with the account's.
  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    if (!sub) {
      const anonymous = readAnonymous();
      fieldsRef.current = anonymous;
      setFieldValues(anonymous);
      setStatus('idle');
      return;
    }
    const local = parseDraft(readOwned<unknown>(journalDraftKey(sub), sub));
    draftRef.current = local;
    fieldsRef.current = local?.fields ?? {};
    setFieldValues(fieldsRef.current);
    setStatus('loading');
    if (!token) return;
    const editsAtLoad = editSeq.current;
    makeAuthenticatedRequest('GET', ENDPOINT, token)
      .then((raw) => {
        if (cancelled) return;
        const server = parseServerJournal(raw);
        if (!server) throw new Error('Unexpected response from ' + ENDPOINT);
        if (chooseJournalCopy(draftRef.current, server, editSeq.current !== editsAtLoad) === 'local') {
          // this browser holds newer answers: send them up instead of replacing them
          void save();
          return;
        }
        storeDraft({ fields: server.fields, editedAt: server.updatedAt ?? Date.now(), synced: true, base: server.updatedAt });
        fieldsRef.current = server.fields;
        setFieldValues(server.fields);
        setStatus('idle');
      })
      .catch(() => {
        if (!cancelled) setStatus('offline');
      });
    return () => {
      cancelled = true;
    };
  }, [known, sub, token, attempt, save, storeDraft]);

  // Leaving with a save still waiting: send it now (the draft is already in this browser either way).
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void save();
      }
    },
    [save],
  );

  const setField = useCallback(
    (key: string, value: string) => {
      if (!known) return;
      const next = { ...fieldsRef.current, [key]: value };
      fieldsRef.current = next;
      setFieldValues(next);
      if (!sub) {
        writeAnonymous(next);
        return;
      }
      editSeq.current += 1;
      storeDraft({ fields: next, editedAt: Date.now(), synced: false, base: draftRef.current?.base ?? null });
      if (!token) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void save();
      }, SAVE_DELAY_MS);
    },
    [known, sub, token, save, storeDraft],
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    fields: fieldValues,
    answered: answeredCount(fieldValues, FIELD_KEYS),
    total: FIELD_KEYS.length,
    ready: known,
    signedIn: Boolean(sub),
    status: known ? status : 'loading',
    setField,
    retry,
  };
}

// --- UI ---

const inputClass =
  'block w-full rounded-md px-3 py-2 text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]';

function StatusNote({ journal }: { journal: LearningJournal }) {
  if (!journal.signedIn) {
    return <>Stored in this browser only.</>;
  }
  return (
    <>
      Saved on your server, so it follows you across devices.
      {journal.status === 'loading' && <span className="ml-2 not-italic text-blue-500 dark:text-[#88c0d0]">Loading…</span>}
      {journal.status === 'saving' && <span className="ml-2 not-italic text-blue-500 dark:text-[#88c0d0]">Saving…</span>}
      {journal.status === 'saved' && <span className="ml-2 not-italic text-green-600 dark:text-[#a3be8c]">Saved</span>}
      {journal.status === 'error' && (
        <span className="ml-2 not-italic text-red-600 dark:text-[#bf616a]">
          Couldn&apos;t save - your answers are kept in this browser and sent next time
        </span>
      )}
      {journal.status === 'offline' && (
        <span className="ml-2 not-italic text-red-600 dark:text-[#bf616a]">
          Couldn&apos;t reach your saved journal - showing this browser&apos;s copy.{' '}
          <button
            type="button"
            onClick={journal.retry}
            className="underline underline-offset-2 hover:text-red-700 dark:hover:text-[#d08770]"
          >
            Try again
          </button>
        </span>
      )}
    </>
  );
}

/** The journal's questions, grouped. */
export function JournalFields({ journal }: { journal: LearningJournal }) {
  const id = useId();
  const categories: Field['category'][] = ['essentials', 'planning', 'reflection'];
  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic" aria-live="polite">
        <StatusNote journal={journal} />
      </p>
      {categories.map((cat) => (
        <fieldset key={cat}>
          <legend className="w-full text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-3 border-b border-gray-100 dark:border-[#4c566a] pb-1">
            {categoryLabels[cat]}
          </legend>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fields
              .filter((f) => f.category === cat)
              .map((field) => {
                const inputId = `${id}-${field.key}`;
                return (
                  <div key={field.key}>
                    <label htmlFor={inputId} className="block text-xs font-medium text-gray-600 dark:text-[#d8dee9] mb-1">
                      {field.label}
                    </label>
                    {field.type === 'textarea' ? (
                      <textarea
                        id={inputId}
                        value={journal.fields[field.key] || ''}
                        onChange={(e) => journal.setField(field.key, e.target.value)}
                        disabled={!journal.ready}
                        className={`${inputClass} resize-y`}
                        placeholder={field.placeholder}
                        rows={3}
                      />
                    ) : (
                      <input
                        id={inputId}
                        type="text"
                        value={journal.fields[field.key] || ''}
                        onChange={(e) => journal.setField(field.key, e.target.value)}
                        disabled={!journal.ready}
                        className={inputClass}
                        placeholder={field.placeholder}
                      />
                    )}
                  </div>
                );
              })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
