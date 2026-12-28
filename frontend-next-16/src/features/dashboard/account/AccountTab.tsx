"use client";

/**
 * Account: who the learner is here, how their study is set up, and what
 * happens to their data. You and Study settings side by side from lg, the
 * journal folded, Your data, then the quiet Delete account last. The shell's
 * useHashTarget reveals #profile #classes #study-settings #streak #vacation
 * #journal #data (opening the journal's fold).
 */

import DeleteAccountCard from "@/components/DeleteAccountCard";
import SectionBoundary from "../shell/SectionBoundary";
import type { PanelProps } from "../shell/types";
import { useDashboardSession } from "../shared/session";
import LearningJournal from "./LearningJournal";
import ProfileSection from "./ProfileSection";
import StudySettings from "./StudySettings";
import { useDataExport } from "./useDataExport";
import YourData from "./YourData";

export default function AccountTab({ anchor }: PanelProps) {
  void anchor;
  const { idToken } = useDashboardSession();
  const exporter = useDataExport();

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-2">
        <SectionBoundary name="profile">
          <ProfileSection />
        </SectionBoundary>
        <SectionBoundary name="study settings">
          <StudySettings />
        </SectionBoundary>
      </div>
      <SectionBoundary name="learning journal">
        <LearningJournal />
      </SectionBoundary>
      <SectionBoundary name="your data">
        <YourData exporter={exporter} />
      </SectionBoundary>
      <SectionBoundary name="delete account">
        <DeleteAccountCard idToken={idToken} onExportData={() => void exporter.download()} isExporting={exporter.busy} />
      </SectionBoundary>
    </div>
  );
}
