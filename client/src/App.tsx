import { useEffect, useMemo, useState, useRef } from "react";
import type { CSSProperties, FormEvent } from "react";
import {
  articleToMarkdown,
  getBookmarks,
  getDevLoginUrl,
  getMe,
  getOAuthStartUrl,
  getRecentConversions,
  getSettings,
  logout,
  type ReaderSettings,
  saveBookmark,
  saveRecentConversion,
  type AuthUser,
  type SavedItem,
  updateSettings,
} from "./api";
import "./App.css";

type ArticleSection = {
  id: string;
  title: string;
  paragraphs: string[];
};

type ArticleView = {
  title: string;
  sections: ArticleSection[];
};

type NavPage = "home" | "reader";

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: "light",
  fontFamily: "serif",
  fontSize: 18,
  lineHeight: 1.65,
};

const FALLBACK_ARTICLE: ArticleView = {
  title: "Understanding Markdown: A Comprehensive Guide",
  sections: [
    {
      id: "introduction-1",
      title: "Introduction",
      paragraphs: [
        "Markdown is a lightweight markup language that you can use to add formatting elements to plaintext text documents...",
      ],
    },
    {
      id: "section-1-2",
      title: "Section 1",
      paragraphs: [
        "Markdown is widely used in blogging, instant messaging, online forums, collaborative software, and documentation pages, and readme files...",
      ],
    },
    {
      id: "section-2-3",
      title: "Section 2",
      paragraphs: [
        "One of the key features of Markdown is its ability to be converted to HTML and many other formats using a tool by the same name...",
      ],
    },
    {
      id: "conclusion-4",
      title: "Conclusion",
      paragraphs: [
        "In conclusion, Markdown is an essential tool for anyone looking to format text quickly and efficiently...",
      ],
    },
  ],
};

function slugify(value: string, index: number): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return normalized ? `${normalized}-${index}` : `section-${index}`;
}

function parseMarkdown(markdown: string): ArticleView {
  if (!markdown.trim()) {
    return FALLBACK_ARTICLE;
  }

  const lines = markdown.split(/\r?\n/);
  let title = "";
  let sectionCount = 0;
  let currentSection: ArticleSection | null = null;
  const sections: ArticleSection[] = [];

  const beginSection = (sectionTitle: string) => {
    if (currentSection) {
      sections.push(currentSection);
    }

    sectionCount += 1;
    currentSection = {
      id: slugify(sectionTitle, sectionCount),
      title: sectionTitle,
      paragraphs: [],
    };
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line || line === "---" || line.startsWith("Source:") || line.startsWith("As of ")) {
      continue;
    }

    const documentTitleMatch = line.match(/^#\s+(.+)/);
    if (documentTitleMatch && !title) {
      title = documentTitleMatch[1].trim();
      continue;
    }

    const sectionTitleMatch = line.match(/^##+\s+(.+)/);
    if (sectionTitleMatch) {
      beginSection(sectionTitleMatch[1].trim());
      continue;
    }

    if (!currentSection) {
      beginSection("Introduction");
    }

    if (!currentSection) {
      continue;
    }

    currentSection!.paragraphs.push(line.replace(/^[-*]\s+/, ""));
  }

  if (currentSection) {
    sections.push(currentSection);
  }

  if (!title) {
    title = "Converted Article";
  }

  if (sections.length === 0) {
    return {
      title,
      sections: [
        {
          id: "content-1",
          title: "Content",
          paragraphs: ["No readable content found for this URL."],
        },
      ],
    };
  }

  return { title, sections };
}

function formatConvertedAt(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return "Recently";
  }

  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getHostLabel(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return "Unknown source";
  }
}

function getBionicSplitIndex(word: string): number {
  const clean = word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  const len = clean.length;

  if (len <= 3) return 1;
  if (len <= 5) return 2;
  if (len <= 8) return 3;
  if (len <= 12) return 4;
  return 5;
}

type BionicNode = string | React.ReactElement;

function makeBionicReading(text: string): BionicNode[] {
  const words = text.split(/(\s+)/);
  return words.map((word, index) => {
    // Keep whitespace as-is
    if (/^\s+$/.test(word)) {
      return word;
    }

    // Extract leading and trailing non-alphanumeric characters
    const leadingMatch = word.match(/^[^A-Za-z0-9]*/);
    const trailingMatch = word.match(/[^A-Za-z0-9]*$/);
    const leading = leadingMatch?.[0] ?? "";
    const trailing = trailingMatch?.[0] ?? "";
    const clean = word.slice(leading.length, word.length - trailing.length);

    if (!clean) return word;

    const splitIndex = getBionicSplitIndex(word);
    const boldPart = clean.slice(0, splitIndex);
    const normalPart = clean.slice(splitIndex);

    return (
      <span key={index}>
        {leading}
        <strong>{boldPart}</strong>
        {normalPart}
        {trailing}
      </span>
    );
  });
}

function cleanMarkdown(md: string): string {
  let cleaned = md;

  // remove markdown images: ![alt](url)
  cleaned = cleaned.replace(/!\[[^\]]*\]\([^)]*\)/g, "");

  // remove empty links/images like [](url)
  cleaned = cleaned.replace(/\[\]\([^)]*\)/g, "");

  // remove markdown links but keep visible text: [text](url) -> text
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

  // remove wikipedia-style escaped citations: [\[5\]], [\[12\]]
  cleaned = cleaned.replace(/\[\\?\[\d+\\?\]\]/g, "");

  // remove normal citation markers: [5], [12]
  cleaned = cleaned.replace(/\[\d+\]/g, "");

  // remove leftover cite anchors / inline cite fragments
  cleaned = cleaned.replace(/\(#cite_note[^)]*\)/g, "");
  cleaned = cleaned.replace(/#cite_note-[^\s)]+/g, "");

  // remove stray escaped parentheses/backslashes from wikipedia markdown
  cleaned = cleaned.replace(/\\([()[\]])/g, "$1");

  // remove duplicated quoted wiki titles at line end, e.g.
  // George Jones "George Jones (publisher)")
  cleaned = cleaned.replace(/\s+"[^"]+"\)\.?/g, "");

  // remove underscores used as markdown emphasis artifacts
  cleaned = cleaned.replace(/_/g, "");

  // remove empty parentheses left behind
  cleaned = cleaned.replace(/\(\s*\)/g, "");

  // collapse extra spaces before punctuation
  cleaned = cleaned.replace(/\s+([.,;:!?])/g, "$1");

  // collapse too many blank lines
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");

  return cleaned.trim();
}

function App() {
  const [loadingSession, setLoadingSession] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<NavPage>("home");
  const [url, setUrl] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [recentConversions, setRecentConversions] = useState<SavedItem[]>([]);
  const [bookmarks, setBookmarks] = useState<SavedItem[]>([]);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [readerSettingsOpen, setReaderSettingsOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusModeEnabled, setFocusModeEnabled] = useState(false);
  const [bionicModeEnabled, setBionicModeEnabled] = useState(false);
  const [currentFocusParagraph, setCurrentFocusParagraph] = useState<string | null>(null);
  const paragraphRefs = useRef<Map<string, HTMLElement>>(new Map());

  const oauthUrl = useMemo(() => getOAuthStartUrl(), []);
  const devLoginUrl = useMemo(() => getDevLoginUrl(), []);
  const articleView = useMemo(() => parseMarkdown(markdown), [markdown]);
  const isSignedOut = !loadingSession && !user;

  // Generate flat list of all paragraphs for focus mode
  const allParagraphs = useMemo(() => {
    const paragraphs: Array<{ id: string; sectionId: string; index: number }> = [];
    articleView.sections.forEach((section) => {
      section.paragraphs.forEach((_, index) => {
        paragraphs.push({
          id: `${section.id}-para-${index}`,
          sectionId: section.id,
          index: paragraphs.length,
        });
      });
    });
    return paragraphs;
  }, [articleView]);

  // Get current focus index and nearby indices
  const currentFocusIndex = useMemo(() => {
    return allParagraphs.findIndex((p) => p.id === currentFocusParagraph);
  }, [currentFocusParagraph, allParagraphs]);

  const nearbyIndices = useMemo(() => {
    if (currentFocusIndex === -1) return new Set();
    const indices = new Set<number>();
    // Previous paragraph and +2 paragraph are "nearby" (light gray)
    if (currentFocusIndex - 1 >= 0) {
      indices.add(currentFocusIndex - 1);
    }
    if (currentFocusIndex + 2 < allParagraphs.length) {
      indices.add(currentFocusIndex + 2);
    }
    return indices;
  }, [currentFocusIndex, allParagraphs]);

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

  useEffect(() => {
    if (!user) {
      setRecentConversions([]);
      setBookmarks([]);
      setSettings(DEFAULT_SETTINGS);
      return;
    }

    let mounted = true;
    Promise.all([getRecentConversions(), getBookmarks(), getSettings()])
      .then(([recentResp, bookmarksResp, settingsResp]) => {
        if (!mounted) return;
        setRecentConversions(recentResp.items);
        setBookmarks(bookmarksResp.items);
        setSettings(settingsResp.settings);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to load saved content");
      });

    return () => {
      mounted = false;
    };
  }, [user]);

  // Rebuild refs whenever article content changes
  useEffect(() => {
    paragraphRefs.current.clear();
    setCurrentFocusParagraph(null);
  }, [articleView]);

  // Setup Focus Mode with viewport center detection
useEffect(() => {
  if (!focusModeEnabled || activePage !== "reader") {
    setCurrentFocusParagraph(null);
    return;
  }

  const getClosestToViewportCenter = () => {
    const elements = Array.from(paragraphRefs.current.values());
    if (elements.length === 0) return null;

    const viewportCenter = window.innerHeight * 0.42;
    let bestEl: HTMLElement | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const el of elements) {
      const rect = el.getBoundingClientRect();

      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        continue;
      }

      const elementCenter = rect.top + rect.height / 2;
      const distance = Math.abs(elementCenter - viewportCenter);

      if (distance < bestDistance) {
        bestDistance = distance;
        bestEl = el;
      }
    }

    return bestEl;
  };

  const updateFocus = () => {
    const closest = getClosestToViewportCenter();
    if (!closest) return;

    setCurrentFocusParagraph((prev) => (prev === closest.id ? prev : closest.id));
  };

  requestAnimationFrame(updateFocus);

  let ticking = false;
  const handleScroll = () => {
    if (ticking) return;
    ticking = true;

    requestAnimationFrame(() => {
      updateFocus();
      ticking = false;
    });
  };

  window.addEventListener("scroll", handleScroll, { passive: true });

  return () => {
    window.removeEventListener("scroll", handleScroll);
  };
}, [focusModeEnabled, activePage, articleView]);

  async function convertUrl(nextUrl: string) {
    const result = await articleToMarkdown(nextUrl);
    const cleanedMarkdown = cleanMarkdown(result.markdown);

    setMarkdown(cleanedMarkdown);

    const convertedTitle = parseMarkdown(cleanedMarkdown).title;
    const saved = await saveRecentConversion({ title: convertedTitle, url: nextUrl });

    setRecentConversions(saved.items);
    setUrl(nextUrl);
    setActivePage("reader");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const nextUrl = url.trim();
    if (!nextUrl) {
      setError("Enter an article URL first.");
      return;
    }

    setBusy(true);
    try {
      await convertUrl(nextUrl);
    } catch (err) {
      setMarkdown("");
      setError(err instanceof Error ? err.message : "Conversion failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevisit(targetUrl: string) {
    setError(null);
    setBusy(true);
    try {
      await convertUrl(targetUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revisit this URL");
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
      setRecentConversions([]);
      setBookmarks([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to logout");
    }
  }

  async function handleBookmark() {
    const nextUrl = url.trim();
    if (!nextUrl || !markdown.trim()) {
      setError("Convert an article before saving a bookmark.");
      return;
    }

    setError(null);
    try {
      const saved = await saveBookmark({ title: articleView.title, url: nextUrl });
      setBookmarks(saved.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save bookmark");
    }
  }

  async function handleShare() {
    if (!markdown.trim()) return;

    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      setError("Could not copy markdown to clipboard.");
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSettingsBusy(true);
    try {
      const saved = await updateSettings(settings);
      setSettings(saved.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSettingsBusy(false);
    }
  }

  const readerStyle = useMemo(() => {
    const fontFamilyMap: Record<ReaderSettings["fontFamily"], string> = {
      serif: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
      sans: '"Avenir Next", "Segoe UI", Helvetica, Arial, sans-serif',
      mono: '"IBM Plex Mono", "SFMono-Regular", Menlo, monospace',
    };

    return {
      "--reader-font-family": fontFamilyMap[settings.fontFamily],
      "--reader-font-size": `${settings.fontSize}px`,
      "--reader-line-height": String(settings.lineHeight),
    } as CSSProperties;
  }, [settings]);

  return (
    <div className={`readerApp ${settings.theme === "dark" ? "themeDark" : "themeLight"}`} style={readerStyle}>
      <header className={`readerHeader ${!user ? "signedOutHeader" : ""}`}>
        <div className="readerBrand">
          <span>MarkdownReader</span>
        </div>

        {user ? (
          <nav className="readerNav" aria-label="Primary">
            <a
              href="#"
              className={activePage === "home" ? "activeNav" : undefined}
              onClick={(event) => {
                event.preventDefault();
                setActivePage("home");
              }}
            >
              Home
            </a>
            <button type="button" className="navSignOut" onClick={handleLogout}>
              Sign out
            </button>
          </nav>
        ) : null}
      </header>

      {user && activePage === "reader" ? (
        <section className="quickSettingsBar" aria-label="Quick settings">
          <div className="quickSettingsTop">
            <span>Reader settings</span>
            <button
              type="button"
              className="quickSettingsToggle"
              onClick={() => setReaderSettingsOpen((current) => !current)}
              aria-expanded={readerSettingsOpen}
              aria-label={readerSettingsOpen ? "Collapse settings panel" : "Expand settings panel"}
            >
              {readerSettingsOpen ? "▾" : "▸"}
            </button>
          </div>

          {readerSettingsOpen ? (
            <form className="quickSettingsForm" onSubmit={handleSaveSettings}>
              <label>
                Theme
                <select
                  value={settings.theme}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, theme: event.target.value as ReaderSettings["theme"] }))
                  }
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label>
                Font
                <select
                  value={settings.fontFamily}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      fontFamily: event.target.value as ReaderSettings["fontFamily"],
                    }))
                  }
                >
                  <option value="serif">Serif</option>
                  <option value="sans">Sans</option>
                  <option value="mono">Mono</option>
                </select>
              </label>

              <label>
                Size ({settings.fontSize}px)
                <input
                  type="range"
                  min={14}
                  max={24}
                  step={1}
                  value={settings.fontSize}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, fontSize: Number(event.target.value) }))
                  }
                />
              </label>

              <label>
                Line ({settings.lineHeight.toFixed(2)})
                <input
                  type="range"
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  value={settings.lineHeight}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, lineHeight: Number(event.target.value) }))
                  }
                />
              </label>

              <label className="focusModeLabel">
                <input
                  type="checkbox"
                  checked={focusModeEnabled}
                  onChange={(event) => setFocusModeEnabled(event.target.checked)}
                />
                Focus Mode
              </label>

              <label className="focusModeLabel">
                <input
                  type="checkbox"
                  checked={bionicModeEnabled}
                  onChange={(event) => setBionicModeEnabled(event.target.checked)}
                />
                Bionic Style
              </label>

              <button type="submit" className="actionBtn" disabled={settingsBusy}>
                {settingsBusy ? "Saving..." : "Save"}
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      <div className="readerLayout">
        <section className={`articlePanel ${isSignedOut ? "articlePanelAuth" : ""}`}>
          {loadingSession ? (
            <>
              <h1>News to Markdown</h1>
              <p className="muted">Checking session…</p>
            </>
          ) : isSignedOut ? (
            <div className="signInBackdrop">
              <div className="signInCard">
                <p className="homeEyebrow">Welcome</p>
                <h1>Sign in to your reader workspace</h1>
                <p className="muted">Convert articles, revisit recent reads, and keep your bookmarks synced.</p>

                <div className="signInCardActions">
                  <a className="actionBtn signInPrimaryBtn" href={oauthUrl}>
                    <span className="googleMark" aria-hidden="true">G</span>
                    Sign in with Google
                  </a>

                  {import.meta.env.DEV ? (
                    <a className="actionBtn secondary signInSecondaryBtn" href={devLoginUrl}>
                      Bypass login (dev)
                    </a>
                  ) : null}
                </div>

                {error ? <p className="error">{error}</p> : null}
              </div>
            </div>
          ) : activePage === "home" ? (
            <>
              <div className="homePageStack">
                <section className="homeHero">
                  <p className="homeEyebrow">Reader workspace</p>
                  <h1 id="home-overview">What should we read next?</h1>
                  <p className="muted">Drop a link below and turn it into clean markdown in one click.</p>
                  <form onSubmit={handleSubmit} className="homeUrlForm">
                    <input
                      id="home-article-url"
                      name="home-article-url"
                      type="url"
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder="Paste an article URL to start reading smarter"
                      required
                    />
                    <button type="submit" className="actionBtn" disabled={busy}>
                      {busy ? "Converting…" : "Convert & Open"}
                    </button>
                  </form>
                </section>

                <section className="recentSection">
                  <div className="recentHeader">
                    <h3>Recently converted</h3>
                  </div>

                  {recentConversions.length === 0 ? (
                    <p className="muted">
                      You have no recent conversions yet. Paste a URL above to create your first card.
                    </p>
                  ) : (
                    <div className="recentGrid">
                      {recentConversions.map((item) => (
                        <article key={item.id} className="recentCard">
                          <p className="recentMeta">
                            {getHostLabel(item.url)} · {formatConvertedAt(item.createdAt)}
                          </p>
                          <h4>{item.title}</h4>
                          <p className="recentUrl">{item.url}</p>
                          <button
                            type="button"
                            className="actionBtn secondary"
                            onClick={() => {
                              void handleRevisit(item.url);
                            }}
                          >
                            Revisit
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                </section>

                <section className="favoritesSection">
                  <div className="recentHeader">
                    <h3>Bookmarks</h3>
                  </div>

                  {bookmarks.length === 0 ? (
                    <p className="muted">
                      No bookmarks yet. Convert an article and click Save Bookmark.
                    </p>
                  ) : (
                    <div className="recentGrid">
                      {bookmarks.map((item) => (
                        <article key={item.id} className="recentCard">
                          <p className="recentMeta">
                            {getHostLabel(item.url)} · {formatConvertedAt(item.createdAt)}
                          </p>
                          <h4>{item.title}</h4>
                          <p className="recentUrl">{item.url}</p>
                          <button
                            type="button"
                            className="actionBtn secondary"
                            onClick={() => {
                              setUrl(item.url);
                              setActivePage("reader");
                            }}
                          >
                            Open Bookmark
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {error ? <p className="error">{error}</p> : null}
            </>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="urlForm">
                <input
                  id="article-url"
                  name="article-url"
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="Paste article URL and click Convert"
                  required
                />
                <button type="submit" className="actionBtn" disabled={busy}>
                  {busy ? "Converting…" : "Convert"}
                </button>
              </form>

              <div className="articleTopRow">
                <h1>{articleView.title}</h1>

                <div className="articleActions">
                  <button
                    type="button"
                    className="actionBtn"
                    disabled={!markdown}
                    onClick={() => {
                      void handleBookmark();
                    }}
                  >
                    Save Bookmark
                  </button>
                  <button
                    type="button"
                    className="actionBtn"
                    disabled={!markdown}
                    onClick={() => {
                      void handleShare();
                    }}
                  >
                    Share
                  </button>
                </div>
              </div>

              {error ? <p className="error">{error}</p> : null}

              <article className={`articleContent ${focusModeEnabled ? "focusMode" : ""}`}>
                {articleView.sections.map((section) => (
                  <section key={section.id} id={section.id} className="articleSection">
                    <h3>{section.title}</h3>
                    {section.paragraphs.map((paragraph, index) => {
                      const paragraphId = `${section.id}-para-${index}`;
                      const globalIndex = allParagraphs.findIndex((p) => p.id === paragraphId);
                      // Current paragraph and next paragraph are both "focused" (black)
                      const isFocused = globalIndex === currentFocusIndex || globalIndex === currentFocusIndex + 1;
                      const isNearby = nearbyIndices.has(globalIndex) && !isFocused;

                      const content = bionicModeEnabled ? makeBionicReading(paragraph) : paragraph;

                      return (
                        <p
                          key={paragraphId}
                          id={paragraphId}
                          className={[
                            "articleParagraph",
                            focusModeEnabled && isFocused ? "focused" : "",
                            focusModeEnabled && isNearby ? "nearby" : "",
                            focusModeEnabled && !isFocused && !isNearby ? "unfocused" : "",
                            bionicModeEnabled ? "bionicReading" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          ref={(el) => {
                            if (el) {
                              paragraphRefs.current.set(paragraphId, el);
                            }
                          }}
                        >
                          {content}
                        </p>
                      );
                    })}
                  </section>
                ))}
              </article>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default App;
