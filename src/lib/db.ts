import Database from "better-sqlite3";
import { homedir } from "os";
import { mkdirSync } from "fs";
import { join } from "path";
import type { Paper, SavedPaper, Note, Ref } from "../types/index.js";

const DB_DIR = join(homedir(), ".eddington");
const DB_PATH = join(DB_DIR, "data.db");

interface PaperRow {
  id: string;
  data: string;
  saved_at: string;
  tags: string;
  notes: string | null;
}

interface NoteRow {
  id: number;
  title: string;
  content: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

interface RefRow {
  id: number;
  paper_id: string;
  added_at: string;
  cite_key: string | null;
}

interface CacheRow {
  key: string;
  data: string;
  cached_at: string;
  ttl_minutes: number;
}

function createDb(): Database.Database {
  mkdirSync(DB_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
      title, content, tags,
      content=notes, content_rowid=id
    );

    CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
      INSERT INTO notes_fts(rowid, title, content, tags)
      VALUES (new.id, new.title, new.content, new.tags);
    END;

    CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, title, content, tags)
      VALUES ('delete', old.id, old.title, old.content, old.tags);
      INSERT INTO notes_fts(rowid, title, content, tags)
      VALUES (new.id, new.title, new.content, new.tags);
    END;

    CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, title, content, tags)
      VALUES ('delete', old.id, old.title, old.content, old.tags);
    END;

    CREATE TABLE IF NOT EXISTS refs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paper_id TEXT NOT NULL,
      added_at TEXT NOT NULL,
      cite_key TEXT
    );

    CREATE TABLE IF NOT EXISTS cache (
      key TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      cached_at TEXT NOT NULL,
      ttl_minutes INTEGER NOT NULL DEFAULT 60
    );
  `);

  return db;
}

let _db: Database.Database | null = null;

function getDb(): Database.Database {
  if (!_db) _db = createDb();
  return _db;
}

// Papers
export function savePaper(paper: Paper, tags: string[] = [], notes?: string): void {
  const db = getDb();
  db.prepare(`
    INSERT OR REPLACE INTO papers (id, data, saved_at, tags, notes)
    VALUES (?, ?, ?, ?, ?)
  `).run(paper.id, JSON.stringify(paper), new Date().toISOString(), JSON.stringify(tags), notes ?? null);
}

export function getPaper(id: string): SavedPaper | undefined {
  const db = getDb();
  const row = db.prepare("SELECT * FROM papers WHERE id = ?").get(id) as PaperRow | undefined;
  if (!row) return undefined;
  return {
    ...JSON.parse(row.data) as Paper,
    savedAt: row.saved_at,
    tags: JSON.parse(row.tags) as string[],
    notes: row.notes ?? undefined,
  };
}

export function listPapers(tag?: string): SavedPaper[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM papers ORDER BY saved_at DESC").all() as PaperRow[];
  const papers = rows.map(r => ({
    ...JSON.parse(r.data) as Paper,
    savedAt: r.saved_at,
    tags: JSON.parse(r.tags) as string[],
    notes: r.notes ?? undefined,
  }));
  if (tag) return papers.filter(p => p.tags.includes(tag));
  return papers;
}

export function deletePaper(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM papers WHERE id = ?").run(id);
}

// Notes
export function addNote(title: string, content: string, tags: string[] = []): Note {
  const db = getDb();
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO notes (title, content, tags, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(title, content, JSON.stringify(tags), now, now);
  return { id: result.lastInsertRowid as number, title, content, tags, createdAt: now, updatedAt: now };
}

export function getNote(id: number): Note | undefined {
  const db = getDb();
  const row = db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as NoteRow | undefined;
  if (!row) return undefined;
  return rowToNote(row);
}

export function listNotes(tag?: string): Note[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM notes ORDER BY updated_at DESC").all() as NoteRow[];
  const notes = rows.map(rowToNote);
  if (tag) return notes.filter(n => n.tags.includes(tag));
  return notes;
}

export function searchNotes(query: string): Note[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT notes.* FROM notes
    JOIN notes_fts ON notes.id = notes_fts.rowid
    WHERE notes_fts MATCH ?
    ORDER BY rank
  `).all(query) as NoteRow[];
  return rows.map(rowToNote);
}

export function updateNote(id: number, updates: { title?: string; content?: string; tags?: string[] }): void {
  const db = getDb();
  const existing = getNote(id);
  if (!existing) throw new Error(`Note ${id} not found`);
  const updated = { ...existing, ...updates };
  db.prepare(`
    UPDATE notes SET title = ?, content = ?, tags = ?, updated_at = ? WHERE id = ?
  `).run(updated.title, updated.content, JSON.stringify(updated.tags), new Date().toISOString(), id);
}

export function deleteNote(id: number): void {
  const db = getDb();
  db.prepare("DELETE FROM notes WHERE id = ?").run(id);
}

export function tagNote(id: number, tag: string): void {
  const note = getNote(id);
  if (!note) throw new Error(`Note ${id} not found`);
  if (!note.tags.includes(tag)) {
    updateNote(id, { tags: [...note.tags, tag] });
  }
}

function rowToNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Refs
export function addRef(paper: Paper, citeKey?: string): void {
  const db = getDb();
  savePaper(paper);
  const existing = db.prepare("SELECT id FROM refs WHERE paper_id = ?").get(paper.id);
  if (existing) throw new Error(`Reference for "${paper.id}" already exists`);
  db.prepare(`
    INSERT INTO refs (paper_id, added_at, cite_key) VALUES (?, ?, ?)
  `).run(paper.id, new Date().toISOString(), citeKey ?? null);
}

export function listRefs(): (SavedPaper & { citeKey?: string; refId: number })[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT r.id as ref_id, r.paper_id, r.cite_key, p.data, p.saved_at, p.tags, p.notes
    FROM refs r JOIN papers p ON r.paper_id = p.id
    ORDER BY r.added_at DESC
  `).all() as (PaperRow & { ref_id: number; cite_key: string | null })[];

  return rows.map(r => ({
    ...JSON.parse(r.data) as Paper,
    savedAt: r.saved_at,
    tags: JSON.parse(r.tags) as string[],
    notes: r.notes ?? undefined,
    citeKey: r.cite_key ?? undefined,
    refId: r.ref_id,
  }));
}

export function removeRef(refId: number): void {
  const db = getDb();
  db.prepare("DELETE FROM refs WHERE id = ?").run(refId);
}

export function searchRefs(query: string): (SavedPaper & { citeKey?: string; refId: number })[] {
  const q = query.toLowerCase();
  return listRefs().filter(r =>
    r.title.toLowerCase().includes(q) ||
    r.authors.some(a => a.toLowerCase().includes(q)) ||
    (r.journal ?? "").toLowerCase().includes(q)
  );
}

// Cache
export function getCached<T>(key: string): T | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM cache WHERE key = ?").get(key) as CacheRow | undefined;
  if (!row) return null;
  const age = (Date.now() - new Date(row.cached_at).getTime()) / 60000;
  if (age > row.ttl_minutes) {
    db.prepare("DELETE FROM cache WHERE key = ?").run(key);
    return null;
  }
  return JSON.parse(row.data) as T;
}

export function setCached(key: string, data: unknown, ttlMinutes = 60): void {
  const db = getDb();
  db.prepare(`
    INSERT OR REPLACE INTO cache (key, data, cached_at, ttl_minutes) VALUES (?, ?, ?, ?)
  `).run(key, JSON.stringify(data), new Date().toISOString(), ttlMinutes);
}

export function clearExpired(): void {
  const db = getDb();
  db.prepare(`
    DELETE FROM cache
    WHERE (julianday('now') - julianday(cached_at)) * 24 * 60 > ttl_minutes
  `).run();
}
