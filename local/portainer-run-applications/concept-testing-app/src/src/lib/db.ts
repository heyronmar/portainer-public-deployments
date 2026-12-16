// SQLite access (server only). One connection per process, opened lazily so `next build` never touches the database.
import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { blank, emailKey, sanitize, type State } from "./survey";

/** `processedAt`: when an admin tagged the hoodie reward as handled (admin-only, never touched by participant saves). */
export type ResponseRow = { id: string; state: State; step: number; submittedAt: string | null; createdAt: string; updatedAt: string; processedAt: string | null };
type RawRow = { id: string; data: string; step: number; submitted_at: string | null; created_at: string; updated_at: string; processed_at: string | null };

const globalForDb = globalThis as unknown as { __ctDb?: Database.Database };

function db(): Database.Database {
  if (globalForDb.__ctDb) return globalForDb.__ctDb;
  const file = process.env.DATABASE_PATH || "/data/concept-test.db";
  mkdirSync(dirname(file), { recursive: true });
  const conn = new Database(file);
  conn.pragma("journal_mode = WAL");
  conn.pragma("busy_timeout = 5000");
  conn.exec(`CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    data JSON NOT NULL,
    step INT NOT NULL DEFAULT 0,
    submitted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  // Additive migration for databases created before the processed tag existed. Existing rows get NULL.
  const cols = conn.prepare("PRAGMA table_info(responses)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "processed_at")) conn.exec("ALTER TABLE responses ADD COLUMN processed_at TEXT");
  globalForDb.__ctDb = conn;
  return conn;
}

const toRow = (r: RawRow): ResponseRow => ({
  id: r.id, state: sanitize(JSON.parse(r.data)), step: r.step, submittedAt: r.submitted_at, createdAt: r.created_at, updatedAt: r.updated_at, processedAt: r.processed_at ?? null,
});

/** 96 random bits, URL-safe. The id doubles as the participant's resume credential. */
export const newId = () => randomBytes(12).toString("base64url");
export const isValidId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{16}$/.test(id);

export function createResponse(): ResponseRow {
  const id = newId(), now = new Date().toISOString(), state = blank();
  state.startedAt = now;
  db().prepare("INSERT INTO responses (id, data, step, submitted_at, created_at, updated_at) VALUES (?, ?, 0, NULL, ?, ?)")
    .run(id, JSON.stringify(state), now, now);
  return { id, state, step: 0, submittedAt: null, createdAt: now, updatedAt: now, processedAt: null };
}

export function getResponse(id: string): ResponseRow | null {
  if (!isValidId(id)) return null;
  const r = db().prepare("SELECT * FROM responses WHERE id = ?").get(id) as RawRow | undefined;
  return r ? toRow(r) : null;
}

export function saveResponse(id: string, state: State): ResponseRow {
  const now = new Date().toISOString();
  state.updatedAt = now;
  db().prepare("UPDATE responses SET data = ?, step = ?, submitted_at = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(state), state.step, state.submittedAt, now, id);
  return getResponse(id)!;
}

/** For the researcher view, to remove test records. Returns false if there was no such row. */
export function deleteResponse(id: string): boolean {
  if (!isValidId(id)) return false;
  return db().prepare("DELETE FROM responses WHERE id = ?").run(id).changes > 0;
}

/** Admin tag for handled rewards. Tagging keeps an existing date; untagging clears it. Never changes answers or updated_at. */
export function setProcessed(ids: string[], on: boolean): number {
  const valid = ids.filter(isValidId);
  const stmt = on
    ? db().prepare("UPDATE responses SET processed_at = ? WHERE id = ? AND processed_at IS NULL")
    : db().prepare("UPDATE responses SET processed_at = NULL WHERE id = ? AND processed_at IS NOT NULL");
  const now = new Date().toISOString();
  return db().transaction(() => valid.reduce((n, id) => n + (on ? stmt.run(now, id) : stmt.run(id)).changes, 0))();
}

/** Another started response using this mailbox (see emailKey): the submitted one, else the furthest along, else the latest. */
export function findByEmail(email: string, exceptId: string, { submittedOnly = false } = {}): ResponseRow | null {
  const key = emailKey(email);
  if (!key) return null;
  const rows = (db().prepare(`SELECT * FROM responses WHERE id != ? AND json_extract(data, '$.introDone') = 1${submittedOnly ? " AND submitted_at IS NOT NULL" : ""}`).all(exceptId) as RawRow[])
    .filter((r) => { const e = (JSON.parse(r.data) as { a?: { swag?: { email?: unknown } } }).a?.swag?.email; return typeof e === "string" && emailKey(e) === key; })
    .sort((a, b) => Number(!!b.submitted_at) - Number(!!a.submitted_at) || b.step - a.step || b.updated_at.localeCompare(a.updated_at));
  return rows.length ? toRow(rows[0]) : null;
}

export function listResponses(): ResponseRow[] {
  return (db().prepare("SELECT * FROM responses ORDER BY updated_at DESC").all() as RawRow[]).map(toRow);
}

export function ping() {
  db().prepare("SELECT 1").get();
}
