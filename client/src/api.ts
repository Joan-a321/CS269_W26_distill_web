export type AuthUser = {
  id: string;
  provider: "google";
  displayName?: string;
  email?: string;
  picture?: string;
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
