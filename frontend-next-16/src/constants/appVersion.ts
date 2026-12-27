/**
 * The single source of truth for the app version shown in the UI.
 *
 * Bump this one line on release - it is rendered in the desktop header and
 * again in the mobile menu overlay, and those two must never disagree.
 */
export const APP_VERSION = 'v0.10.5';

/** Full label as shown to users, e.g. `Public Alpha v0.8.4`. */
export const APP_VERSION_LABEL = `Public Alpha ${APP_VERSION}`;
