'use client';

// "Add to Anki" inside the mining dialog.
//
// Renders nothing at all unless AnkiConnect answers on this machine, so nobody
// who does not use Anki ever sees it. When it does answer, the reader picks a
// deck, a note type and which field takes what - once - and every later card is
// one click, panel image included.
//
// Sending cards to Anki needs an account: when signed out
// the button stays, and a tap explains instead of adding the note.

import { useCallback, useEffect, useState } from 'react';
import { ArrowUpTrayIcon, Cog6ToothIcon, CheckIcon } from '@heroicons/react/24/outline';
import {
  ankiAvailable,
  ankiDecks,
  ankiModels,
  ankiModelFields,
  ankiAddNote,
  guessFieldMap,
  loadAnkiConfig,
  saveAnkiConfig,
  type AnkiConfig,
  type AnkiNoteInput,
} from './anki';

const SELECT =
  'w-full px-2 py-1.5 rounded-md border text-xs transition-colors bg-white dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] text-gray-900 dark:text-[#eceff4] focus:border-blue-500 dark:focus:border-[#88c0d0] focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-[#88c0d0]/20';
const LABEL =
  'block text-[10px] font-semibold tracking-widest text-gray-500 dark:text-[#81a1c1] uppercase mb-1';

export default function AnkiExport({
  note,
  onAdded,
  enabled = true,
}: {
  note: AnkiNoteInput;
  onAdded?: () => void;
  /** Probe AnkiConnect at all? (The reader's Anki setting.) */
  enabled?: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [config, setConfig] = useState<AnkiConfig | null>(null);
  const [decks, setDecks] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const ok = await ankiAvailable();
      if (cancelled || !ok) return;
      setAvailable(true);
      try {
        const [deckNames, modelNames] = await Promise.all([ankiDecks(), ankiModels()]);
        if (cancelled) return;
        setDecks(deckNames);
        setModels(modelNames);
        const stored = loadAnkiConfig();
        const model = stored?.model && modelNames.includes(stored.model) ? stored.model : modelNames[0];
        const modelFields = model ? await ankiModelFields(model) : [];
        if (cancelled) return;
        setFields(modelFields);
        const next: AnkiConfig = {
          deck: stored?.deck && deckNames.includes(stored.deck) ? stored.deck : deckNames[0] ?? '',
          model: model ?? '',
          fields: stored?.fields && stored.model === model ? stored.fields : guessFieldMap(modelFields),
          tags: stored?.tags ?? ['hanabira', 'manga'],
        };
        setConfig(next);
        // An unconfigured reader is shown the mapping once, rather than
        // discovering later that everything landed in the wrong field.
        if (!stored) setShowSettings(true);
      } catch {
        setAvailable(false);
      }
    })();
    return () => { cancelled = true; };
  }, [enabled]);

  const update = useCallback((patch: Partial<AnkiConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      saveAnkiConfig(next);
      return next;
    });
  }, []);

  const pickModel = useCallback(async (model: string) => {
    try {
      const modelFields = await ankiModelFields(model);
      setFields(modelFields);
      update({ model, fields: guessFieldMap(modelFields) });
    } catch {
      setError('Could not read that note type.');
    }
  }, [update]);

  const add = useCallback(async () => {
    if (!config) return;
    setBusy(true);
    setError('');
    try {
      await ankiAddNote(config, note);
      setAdded(true);
      onAdded?.();
      setTimeout(() => setAdded(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anki refused the note.');
    } finally {
      setBusy(false);
    }
  }, [config, note, onAdded]);

  if (!enabled || !available || !config) return null;

  const fieldSelect = (
    key: keyof AnkiConfig['fields'],
    label: string,
    optional = true
  ) => (
    <div>
      <label className={LABEL}>{label}</label>
      <select
        aria-label={`Anki field for ${label}`}
        className={SELECT}
        value={config.fields[key] ?? ''}
        onChange={(e) =>
          update({ fields: { ...config.fields, [key]: e.target.value || undefined } })
        }
      >
        {optional && <option value="">(skip)</option>}
        {fields.map((f) => (
          <option key={f} value={f}>{f}</option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]/40 p-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={add}
          disabled={busy || !note.word.trim()}
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-gray-900 dark:bg-[#434c5e] text-white hover:bg-gray-800 dark:hover:bg-[#4c566a] disabled:opacity-50 transition-colors"
        >
          {added ? (
            <><CheckIcon className="h-4 w-4" /> Added to Anki</>
          ) : busy ? (
            'Adding…'
          ) : (
            <>
              <ArrowUpTrayIcon className="h-4 w-4" /> Add to Anki
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          aria-label="Anki deck and field settings"
          title="Deck, note type and field mapping"
          className="p-2 rounded-lg text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
        >
          <Cog6ToothIcon className="h-4 w-4" />
        </button>
      </div>

      {!showSettings && (
        <p className="mt-1.5 text-[10px] text-gray-500 dark:text-[#81a1c1] truncate">
          {config.deck} · {config.model}
          {config.fields.image ? ' · with the panel image' : ''}
        </p>
      )}

      {showSettings && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="col-span-2 grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL}>Deck</label>
              <select
                aria-label="Anki deck"
                className={SELECT}
                value={config.deck}
                onChange={(e) => update({ deck: e.target.value })}
              >
                {decks.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>Note type</label>
              <select
                aria-label="Anki note type"
                className={SELECT}
                value={config.model}
                onChange={(e) => { void pickModel(e.target.value); }}
              >
                {models.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
          {fieldSelect('word', 'Word field', false)}
          {fieldSelect('reading', 'Reading')}
          {fieldSelect('meaning', 'Meaning')}
          {fieldSelect('sentence', 'Sentence')}
          {fieldSelect('sentenceTranslation', 'Sentence translation')}
          {fieldSelect('image', 'Panel image')}
        </div>
      )}

      {error && (
        <p className="mt-2 text-[11px] text-red-600 dark:text-[#bf616a]">{error}</p>
      )}

    </div>
  );
}
