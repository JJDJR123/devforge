const NAV_STORAGE_VERSION = 3;

export function navStorageKey(scope: 'admin' | 'public', userId: string | null | undefined): string {
  if (!userId) return '';
  return `devforge.nav.v${NAV_STORAGE_VERSION}:${scope}:${userId}`;
}

export function readExpandedNav(key: string): Set<string> {
  if (!key) return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function writeExpandedNav(key: string, expanded: Set<string>): void {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify([...expanded]));
  } catch {
    /* storage can be unavailable in private mode */
  }
}
