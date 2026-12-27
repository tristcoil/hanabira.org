"use client";

import BottomSheet from "./BottomSheet";
import { PlayerSettingsPanel, type PlayerSettingsProps } from "@/components-parser/PlayerSettings";

export type { PhoneWordsMode, PhoneEnMode, SheetJob } from "@/components-parser/PlayerSettings";

/** Phone: the shared player settings in a bottom sheet (desktop uses a popover). */
export default function PhoneSettingsSheet({ isOpen, onClose, ...p }: PlayerSettingsProps & { isOpen: boolean; onClose: () => void }) {
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Settings">
      <PlayerSettingsPanel {...p} />
    </BottomSheet>
  );
}
