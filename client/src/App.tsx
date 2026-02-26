import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  articleToMarkdown,
  getDevLoginUrl,
  getMe,
  getOAuthStartUrl,
  logout,
  type AuthUser,
} from "./api";
import "./App.css";

function downloadMarkdown(content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "news.md";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

function App() {
  const [loadingSession, setLoadingSession] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [url, setUrl] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oauthUrl = useMemo(() => getOAuthStartUrl(), []);
  const devLoginUrl = useMemo(() => getDevLoginUrl(), []);

  useEffect(() => {
    let mounted = true;
    getMe()
      .then(({ user: currentUser }) => {
        if (!mounted) return;
        setUser(currentUser);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const message = err instanceof Error ? err.message : "Failed to check auth session";
        setError(message);
      })
      .finally(() => {
        if (!mounted) return;
        setLoadingSession(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!url.trim()) {
      setError("Enter an article URL first.");
      return;
    }

    setBusy(true);
    try {
      const result = await articleToMarkdown(url.trim());
      setMarkdown(result.markdown);
    } catch (err) {
      setMarkdown("");
      setError(err instanceof Error ? err.message : "Conversion failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setError(null);
    try {
      await logout();
      setUser(null);
      setMarkdown("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to logout");
    }
  }

  if (loadingSession) {
    return (
      <main className="page">
        <section className="card">
          <h1>News to Markdown</h1>
          <p>Checking session…</p>
        </section>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page">
        <section className="card">
          <h1>News to Markdown</h1>
          <p>Sign in to convert an article URL into clean Markdown.</p>
          <a className="btn" href={oauthUrl}>
            Sign in with Google
          </a>
          {import.meta.env.DEV ? (
            <a className="btn secondary" href={devLoginUrl}>
              Bypass login (dev)
            </a>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
        </section>
      </main>
    );
  }

  const displayName = user.displayName ?? user.email ?? user.id;

  return (
    <main className="page">
      <section className="card">
        <div className="headerRow">
          <h1>News to Markdown</h1>
          <button type="button" className="btn secondary" onClick={handleLogout}>
            Sign out
          </button>
        </div>

        <p className="muted">Signed in as {displayName}</p>

        <form onSubmit={handleSubmit} className="form">
          <label htmlFor="article-url">Article URL</label>
          <input
            id="article-url"
            name="article-url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/news/story"
            required
          />
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Converting…" : "Convert to Markdown"}
          </button>
        </form>

        {error ? <p className="error">{error}</p> : null}

        <label htmlFor="markdown-output">Markdown</label>
        <textarea
          id="markdown-output"
          value={markdown}
          onChange={(event) => setMarkdown(event.target.value)}
          placeholder="Converted Markdown will appear here"
          rows={18}
        />

        <button
          type="button"
          className="btn"
          disabled={!markdown}
          onClick={() => downloadMarkdown(markdown)}
        >
          Download as news.md
        </button>
      </section>
    </main>
  );
}

export default App;
