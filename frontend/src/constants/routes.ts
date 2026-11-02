export const ROOT_PATH = "/";
export const ADMIN_PATH = "/admin";

const KNOWN_PATHS: readonly string[] = [ROOT_PATH, ADMIN_PATH];

/**
 * Remove trailing slashes from a URL pathname while preserving the root path.
 *
 * @param pathname - Raw URL pathname.
 * @returns Pathname without trailing slashes, or ROOT_PATH when empty.
 */
export const normalizePath = (pathname: string): string => {
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed === "" ? ROOT_PATH : trimmed;
};

/**
 * Check whether a URL pathname maps to a client-side route.
 *
 * @param pathname - Raw URL pathname.
 * @returns True when the normalized pathname is a known route.
 */
export const isKnownPath = (pathname: string): boolean => KNOWN_PATHS.includes(normalizePath(pathname));
