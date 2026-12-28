"use client";

// /manga-reader: the shelf, and - while a volume is open - the reader over it.
// This component only wires things together: auth and settings into the
// store, the controllers' hooks, and the hidden file inputs.

import { useEffect, useRef } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { computeCoverage } from "@/features/coverage/coverage";
import { getKnownWords } from "@/features/coverage/knownWords";
import VocabPreview from "../VocabPreview";
import { filesFromInput } from "../grouping";
import { setNotifier } from "./notify";
import { loadSettings, useReader } from "./store";
import { importPicked, loadSample, refreshLibrary, registerPickers } from "./volume";
import { attachOcrQueue } from "./ocr";
import { useKnowledgeEffects } from "./knowledge";
import { wireVocab } from "./vocab";
import { useSyncEffects, wireSync } from "./sync";
import { markWord, savePreviewWord } from "./mining";
import LibraryScreen from "./LibraryScreen";
import ReaderScreen from "./ReaderScreen";
import { Refresher } from "./Dialogs";

/** `webkitdirectory` is missing from React's typings; every major browser has it. */
const DIRECTORY_INPUT_PROPS = { webkitdirectory: "", directory: "" } as unknown as React.InputHTMLAttributes<HTMLInputElement>;

function useAuthIntoStore() {
  const { user } = useUser();
  useEffect(() => {
    const set = useReader.getState().set;
    set({ auth: { loggedIn: true, userId: user.sub ?? "", idToken: "", resolved: false } });
    let cancelled = false;
    fetchTokensCached()
      .then((t) => {
        if (!cancelled) set({ auth: { loggedIn: true, userId: user.sub ?? "", idToken: pickBestToken(t) || t.idToken, resolved: true } });
      })
      .catch(() => {
        if (!cancelled) set({ auth: { loggedIn: true, userId: user.sub ?? "", idToken: "", resolved: true } });
      });
    return () => {
      cancelled = true;
    };
  }, [user]);
}

function useViewport() {
  useEffect(() => {
    // The pointer can change without a resize (a tablet's keyboard cover).
    const coarse = window.matchMedia("(pointer: coarse)");
    const update = () =>
      useReader.getState().set({
        viewport: {
          w: window.innerWidth,
          h: window.innerHeight,
          touch: coarse.matches,
        },
      });
    update();
    window.addEventListener("resize", update);
    coarse.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      coarse.removeEventListener("change", update);
    };
  }, []);
}

/** "What should I read next": the share of each shelf volume's words the reader knows. */
function useShelfCoverage() {
  const library = useReader((s) => s.library);
  const idToken = useReader((s) => s.auth.idToken);
  useEffect(() => {
    if (!idToken) return;
    const withWords = library.filter((v) => (v.words?.length ?? 0) > 0 && (v.totalTokens ?? 0) > 0);
    if (!withWords.length) return;
    let cancelled = false;
    void getKnownWords(idToken)
      .then((known) => {
        if (cancelled) return;
        const next: Record<string, number> = {};
        for (const v of withWords) next[v.id] = Math.round(computeCoverage(v.words!, v.totalTokens!, known).tokenPct);
        useReader.getState().set({ shelfCoverage: next });
      })
      .catch(() => { /* no known-words service: the shelf says nothing */ });
    return () => { cancelled = true; };
  }, [library, idToken]);
}

export default function MangaReaderApp() {
  const { showToast } = useToast();
  const hasPages = useReader((s) => s.pages.length > 0);
  const preview = useReader((s) => s.preview);
  const savedWords = useReader((s) => s.savedWords);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useAuthIntoStore();
  useViewport();
  useKnowledgeEffects();
  useSyncEffects();
  useShelfCoverage();

  useEffect(() => {
    setNotifier(showToast);
    return () => setNotifier(null);
  }, [showToast]);

  useEffect(() => {
    useReader.getState().set({ settings: loadSettings() });
    attachOcrQueue();
    wireVocab();
    wireSync();
    registerPickers(() => fileRef.current?.click(), () => folderRef.current?.click());
    void refreshLibrary();
    // /manga-reader?sample=1 (class materials link here) opens the sample at once.
    if (/[?&]sample=1/.test(window.location.search)) void loadSample();
    return () => registerPickers(null, null);
  }, []);

  return (
    <>
      <div inert={hasPages || undefined} aria-hidden={hasPages || undefined}>
        <LibraryScreen />
      </div>
      {hasPages && <ReaderScreen />}
      {preview && (
        <VocabPreview
          title={preview.title}
          entries={preview.entries}
          notes={preview.notes}
          savedWords={savedWords}
          onClose={() => useReader.getState().set({ preview: null })}
          onSave={(row) => { void savePreviewWord(row); }}
          onMarkKnown={(row) => { void markWord(row.w, row.w, "known"); }}
        />
      )}
      <Refresher />
      <input
        ref={fileRef}
        type="file"
        accept="image/*,.zip,.cbz,.mokuro,.json"
        multiple
        className="sr-only"
        aria-label="Choose manga images, archives or .mokuro files"
        onChange={(e) => {
          const picked = filesFromInput(e.target.files);
          e.target.value = "";
          if (picked.length) void importPicked(picked);
        }}
      />
      <input
        ref={folderRef}
        type="file"
        multiple
        className="sr-only"
        aria-label="Choose a folder of manga volumes"
        onChange={(e) => {
          const picked = filesFromInput(e.target.files);
          e.target.value = "";
          if (picked.length) void importPicked(picked);
        }}
        {...DIRECTORY_INPUT_PROPS}
      />
    </>
  );
}
