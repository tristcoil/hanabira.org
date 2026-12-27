// Toasts from the reader's controller modules, which live outside React.
// MangaReaderApp hands the ToastProvider's showToast in on mount.

export interface ReaderToast {
  type: "success" | "error" | "info";
  message: string;
  description?: string;
  duration?: number;
}

let impl: ((toast: ReaderToast) => void) | null = null;

export function setNotifier(fn: ((toast: ReaderToast) => void) | null): void {
  impl = fn;
}

export function notify(toast: ReaderToast): void {
  impl?.(toast);
}

