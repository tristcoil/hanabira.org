"use client";

import { ReactNode } from "react";
import { DossierProvider } from "@/components/knowledge/DossierProvider";

interface ProvidersProps {
  children: ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  // One word dossier for every page: useDossier().open(word, lang)
  return <DossierProvider>{children}</DossierProvider>;
}
