/** What the shell hands every tab panel. Panels mount only once the session is ready. */
export interface PanelProps {
  /** The URL's hash target without "#" (e.g. "vacation"), or null. useHashTarget already reveals it. */
  anchor: string | null;
}
