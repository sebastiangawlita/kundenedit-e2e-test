// Spielt alle noch fehlenden Dateien aus db/ ein. Läuft bei jedem Vercel-Build automatisch.
import fs from 'node:fs';
import { pool, tx } from '../src/db.js';

const ordner = new URL('../db/', import.meta.url);
await tx(async q => {
  await q('select pg_advisory_xact_lock(4711)');
  await q('create table if not exists migration (name text primary key, am timestamptz not null default now())');
  const da = new Set((await q('select name from migration')).map(z => z.name));
  for (const name of fs.readdirSync(ordner).filter(n => n.endsWith('.sql')).sort()) {
    if (da.has(name)) continue;
    await q(fs.readFileSync(new URL(name, ordner), 'utf8'));
    await q('insert into migration (name) values ($1)', [name]);
    console.log('Eingespielt:', name);
  }
});
await pool.end();
