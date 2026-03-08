export type AuthUser = {
  id: string;
  provider: "google";
  displayName?: string;
  email?: string;
  picture?: string;
};

export type SavedItem = {
  id: string;
  title: string;
  url: string;
  createdAt: string;
};

export type ReaderSettings = {
  theme: "light" | "dark";
  fontFamily: "serif" | "sans" | "mono";
  fontSize: number;
  lineHeight: number;
};

const API_BASE = import.meta.env.VITE_API_BASE_URL?.trim() || "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const body = (await resp.json().catch(() => null)) as
    | T
    | { error?: string }
    | null;

  if (!resp.ok) {
    const message =
      body && typeof body === "object" && "error" in body && body.error
        ? body.error
        : `Request failed (${resp.status})`;
    throw new Error(message);
  }

  return body as T;
}

export function getOAuthStartUrl() {
  return `${API_BASE}/auth/google`;
}

export function getDevLoginUrl() {
  return `${API_BASE}/auth/dev-login`;
}

export async function getMe() {
  return request<{ user: AuthUser | null }>("/auth/me", { method: "GET" });
}

export async function logout() {
  return request<{ ok: boolean }>("/auth/logout", { method: "POST" });
}

export async function articleToMarkdown(url: string) {
  return request<{ markdown: string }>("/api/article-to-markdown", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function getRecentConversions() {
  return request<{ items: SavedItem[] }>("/api/recent-conversions", { method: "GET" });
}

export async function saveRecentConversion(payload: { title: string; url: string }) {
  return request<{ items: SavedItem[] }>("/api/recent-conversions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getBookmarks() {
  return request<{ items: SavedItem[] }>("/api/bookmarks", { method: "GET" });
}

export async function saveBookmark(payload: { title: string; url: string }) {
  return request<{ items: SavedItem[] }>("/api/bookmarks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getSettings() {
  return request<{ settings: ReaderSettings }>("/api/settings", { method: "GET" });
}

export async function updateSettings(settings: ReaderSettings) {
  return request<{ settings: ReaderSettings }>("/api/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}
