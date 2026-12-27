/** Plan-tab variants of the shared recipes (shared/ui.ts). */

import { textLink } from "../shared/ui";

/** The text link at text-xs (appending text-xs to textLink would lose to its text-sm). */
export const textLinkXs = textLink.replace("text-sm", "text-xs");

