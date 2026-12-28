"use client";

/**
 * "Download my data": the server's export (everything account deletion
 * would erase, flask modules/data_export.py) plus this browser's own study
 * data (exportContents.collectLocalData), saved as one JSON file. Shared by
 * Your data and the delete dialog's "Download my data first".
 */

import { useCallback, useRef, useState } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { useDashboardSession } from "../shared/session";
import { collectLocalData } from "./exportContents";
import { statusCode } from "./requestErrors";
import { localDayKey } from "./vacationRules";

export interface DataExport {
  download: () => Promise<void>;
  busy: boolean;
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useDataExport(): DataExport {
  const { sub, idToken } = useDashboardSession();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const download = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const server: unknown = await makeAuthenticatedRequest("GET", "/f-api/v1/export-user-data", idToken);
      if (!server || typeof server !== "object" || Array.isArray(server)) throw new Error("Unexpected export response");
      const payload = {
        ...(server as Record<string, unknown>),
        localStorageData: collectLocalData(browserStorage(), sub),
        localStorageNote: "Saved in this browser only, not in your account.",
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const fileName = `hanabira-data-export-${localDayKey()}.json`;
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // some browsers read the blob after click() returns
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      showToast({ type: "success", message: "Your data is downloading", description: fileName, duration: 7000 });
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't prepare your data",
        description:
          statusCode(error) === 429 ? "Downloads are limited to 3 an hour. Please try again later." : "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [idToken, sub, showToast]);

  return { download, busy };
}
