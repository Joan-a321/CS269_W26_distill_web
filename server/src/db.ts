import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";

export type StoredItem = {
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

type UserRecordInput = {
  id: string;
  provider: "google";
  displayName?: string;
  email?: string;
  picture?: string;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");
const DB_FILE = path.join(DATA_DIR, "distill.sqlite");

let db: sqlite3.Database | null = null;

function getDb(): sqlite3.Database {
  if (!db) {
    throw new Error("Database not initialized");
  }
  return db;
}

function run(sql: string, params: unknown[] = []): Promise<void> {
  const instance = getDb();
  return new Promise((resolve, reject) => {
    instance.run(sql, params, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const instance = getDb();
  return new Promise((resolve, reject) => {
    instance.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows as T[]);
    });
  });
}

function mapRows(rows: Array<{ id: string | number; title: string; url: string; created_at: string }>) {
  return rows.map((row) => ({
    id: String(row.id),
    title: row.title,
    url: row.url,
    createdAt: row.created_at,
  }));
}

export async function initDatabase(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  sqlite3.verbose();
  db = new sqlite3.Database(DB_FILE);

  await run("PRAGMA journal_mode = WAL;");
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      display_name TEXT,
      email TEXT,
      picture TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  await run(`
    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY,
      theme TEXT NOT NULL DEFAULT 'light',
      font_family TEXT NOT NULL DEFAULT 'serif',
      font_size INTEGER NOT NULL DEFAULT 18,
      line_height REAL NOT NULL DEFAULT 1.65
    );
  `);
  await run(`
    CREATE TABLE IF NOT EXISTS recent_conversions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, url)
    );
  `);
  await run(`
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, url)
    );
  `);
  await run(`
    CREATE INDEX IF NOT EXISTS idx_users_last_login
    ON users (last_login_at DESC);
  `);
  await run(`
    CREATE INDEX IF NOT EXISTS idx_recent_user_created
    ON recent_conversions (user_id, created_at DESC);
  `);
  await run(`
    CREATE INDEX IF NOT EXISTS idx_bookmarks_user_created
    ON bookmarks (user_id, created_at DESC);
  `);
}

export async function listRecent(userId: string): Promise<StoredItem[]> {
  const rows = await all<{ id: string; title: string; url: string; created_at: string }>(`
    SELECT id, title, url, created_at
    FROM recent_conversions
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 4;
  `, [userId]);
  return mapRows(rows);
}

export async function addRecent(
  userId: string,
  input: { title: string; url: string },
): Promise<StoredItem[]> {
  const now = new Date().toISOString();
  await run(
    `
      INSERT INTO recent_conversions (user_id, title, url, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, url)
      DO UPDATE SET
        title = excluded.title,
        created_at = excluded.created_at;
    `,
    [userId, input.title, input.url, now],
  );
  await run(
    `
      DELETE FROM recent_conversions
      WHERE id IN (
        SELECT id
        FROM recent_conversions
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT -1 OFFSET 4
      );
    `,
    [userId],
  );

  return listRecent(userId);
}

export async function listBookmarks(userId: string): Promise<StoredItem[]> {
  const rows = await all<{ id: string; title: string; url: string; created_at: string }>(`
    SELECT id, title, url, created_at
    FROM bookmarks
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 50;
  `, [userId]);
  return mapRows(rows);
}

export async function addBookmark(
  userId: string,
  input: { title: string; url: string },
): Promise<StoredItem[]> {
  const now = new Date().toISOString();
  await run(
    `
      INSERT INTO bookmarks (user_id, title, url, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, url)
      DO UPDATE SET
        title = excluded.title,
        created_at = excluded.created_at;
    `,
    [userId, input.title, input.url, now],
  );

  return listBookmarks(userId);
}

export async function upsertUser(input: UserRecordInput): Promise<void> {
  const now = new Date().toISOString();
  await run(
    `
      INSERT INTO users (id, provider, display_name, email, picture, last_login_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id)
      DO UPDATE SET
        provider = excluded.provider,
        display_name = excluded.display_name,
        email = excluded.email,
        picture = excluded.picture,
        last_login_at = excluded.last_login_at;
    `,
    [
      input.id,
      input.provider,
      input.displayName ?? null,
      input.email ?? null,
      input.picture ?? null,
      now,
    ],
  );
}

function normalizeSettings(input: Partial<ReaderSettings>): ReaderSettings {
  const theme = input.theme === "dark" ? "dark" : "light";
  const fontFamily =
    input.fontFamily === "sans" || input.fontFamily === "mono" ? input.fontFamily : "serif";
  const rawFontSize = typeof input.fontSize === "number" ? input.fontSize : NaN;
  const rawLineHeight = typeof input.lineHeight === "number" ? input.lineHeight : NaN;
  const fontSize = Number.isFinite(rawFontSize)
    ? Math.min(24, Math.max(14, Math.round(rawFontSize)))
    : 18;
  const lineHeight = Number.isFinite(rawLineHeight)
    ? Math.min(2.2, Math.max(1.2, rawLineHeight))
    : 1.65;
  return { theme, fontFamily, fontSize, lineHeight };
}

export async function getSettings(userId: string): Promise<ReaderSettings> {
  const rows = await all<{
    theme: string;
    font_family: string;
    font_size: number;
    line_height: number;
  }>(
    `
      SELECT theme, font_family, font_size, line_height
      FROM user_settings
      WHERE user_id = ?
      LIMIT 1;
    `,
    [userId],
  );

  if (rows.length === 0) {
    return normalizeSettings({});
  }

  const row = rows[0];
  return normalizeSettings({
    theme: row.theme as ReaderSettings["theme"],
    fontFamily: row.font_family as ReaderSettings["fontFamily"],
    fontSize: Number(row.font_size),
    lineHeight: Number(row.line_height),
  });
}

export async function saveSettings(
  userId: string,
  input: ReaderSettings,
): Promise<ReaderSettings> {
  const next = normalizeSettings(input);
  await run(
    `
      INSERT INTO user_settings (user_id, theme, font_family, font_size, line_height)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id)
      DO UPDATE SET
        theme = excluded.theme,
        font_family = excluded.font_family,
        font_size = excluded.font_size,
        line_height = excluded.line_height;
    `,
    [userId, next.theme, next.fontFamily, next.fontSize, next.lineHeight],
  );

  return getSettings(userId);
}
