const KEY = "cramly:active-room";

export function loadActiveRoom(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveActiveRoom(code: string): void {
  try {
    window.sessionStorage.setItem(KEY, code);
  } catch {
    return;
  }
}

export function clearActiveRoom(code?: string): void {
  try {
    if (!code || window.sessionStorage.getItem(KEY) === code) {
      window.sessionStorage.removeItem(KEY);
    }
  } catch {
    return;
  }
}
