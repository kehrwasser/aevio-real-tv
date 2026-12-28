import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function createSqliteCache(path = '.aevio/clips.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS provider_cache (name TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const read = db.prepare('SELECT payload FROM provider_cache WHERE name = ?');
  const write = db.prepare('INSERT INTO provider_cache VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload');
  return {
    get(name) { const result = read.get(name); return result ? JSON.parse(result.payload) : undefined; },
    set(name, data) { write.run(name, JSON.stringify(data)); },
    close() { db.close(); }
  };
}
