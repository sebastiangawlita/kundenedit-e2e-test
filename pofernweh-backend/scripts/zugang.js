// Notfall: neuer Zugangslink für ein Konto, wenn Passwort oder Handy weg sind.  npm run zugang -- name@firma.de
import { pool, q } from '../src/db.js';
import { zugangslink } from '../src/seiten/zugang.js';

const [n] = await q('update nutzer set passwort = null, totp = null, totp_aktiv = false, totp_schritt = 0 where email = $1 returning id', [(process.argv[2] || '').toLowerCase()]);
if (n) { await q('delete from sitzung where nutzer_id = $1', [n.id]); console.log('Gilt drei Tage und nur einmal:', await zugangslink(q, n.id, process.env.APP_URL || 'http://localhost:3000')); }
else { console.error('Kein Konto mit dieser E-Mail.'); process.exitCode = 1; }
await pool.end();
