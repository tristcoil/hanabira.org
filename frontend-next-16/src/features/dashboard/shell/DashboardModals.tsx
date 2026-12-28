"use client";

/**
 * Dashboard-wide modals, mounted once by the shell. Today's welcome row and
 * Account › Your data both open the same Anki import:
 *   const { openAnkiImport } = useDashboardModals();
 *   openAnkiImport({ onImported: refresh });
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import AnkiImportModal from "@/components/AnkiImportModal";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { useStudyLang } from "../shared/useStudyLang";

export interface AnkiImportOptions {
  /** The deck's language; defaults to the study language. */
  lang?: StudyLang;
  /** Runs after a successful import (refetch what the import changed). */
  onImported?: () => void;
}

export interface DashboardModalsApi {
  openAnkiImport: (options?: AnkiImportOptions) => void;
}

const DashboardModalsContext = createContext<DashboardModalsApi | null>(null);

export function useDashboardModals(): DashboardModalsApi {
  const api = useContext(DashboardModalsContext);
  if (!api) throw new Error("useDashboardModals is only available inside the dashboard shell");
  return api;
}

export function DashboardModalsProvider({ children }: { children: ReactNode }) {
  const { lang: studyLang } = useStudyLang();
  const studyLangRef = useRef(studyLang);
  studyLangRef.current = studyLang;
  const [anki, setAnki] = useState<{ open: boolean; lang: StudyLang }>({ open: false, lang: studyLang });
  const onImported = useRef<(() => void) | undefined>(undefined);

  const openAnkiImport = useCallback((options: AnkiImportOptions = {}) => {
    onImported.current = options.onImported;
    // fixed while open: the modal resets on a defaultLang change, and another tab switching the study language must not discard a parsed deck
    setAnki({ open: true, lang: options.lang ?? studyLangRef.current });
  }, []);
  const api = useMemo(() => ({ openAnkiImport }), [openAnkiImport]);

  return (
    <DashboardModalsContext.Provider value={api}>
      {children}
      <AnkiImportModal
        open={anki.open}
        onClose={() => setAnki((s) => ({ ...s, open: false }))}
        onImported={() => onImported.current?.()}
        defaultLang={API_LANG[anki.lang]}
      />
    </DashboardModalsContext.Provider>
  );
}
