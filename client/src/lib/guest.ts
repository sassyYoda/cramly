export interface GuestPass {
  token: string;
  id: string;
  name: string;
}

const key = (code: string) => `cramly:guest:${code}`;

export function loadGuestPass(code: string): GuestPass | null {
  try {
    const raw = window.localStorage.getItem(key(code));
    const parsed = raw ? (JSON.parse(raw) as Partial<GuestPass>) : null;
    if (parsed && typeof parsed.token === "string" && typeof parsed.id === "string" && typeof parsed.name === "string") {
      return { token: parsed.token, id: parsed.id, name: parsed.name };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveGuestPass(code: string, pass: GuestPass): void {
  try {
    window.localStorage.setItem(key(code), JSON.stringify(pass));
  } catch {
    return;
  }
}

export function clearGuestPass(code: string): void {
  try {
    window.localStorage.removeItem(key(code));
  } catch {
    return;
  }
}
