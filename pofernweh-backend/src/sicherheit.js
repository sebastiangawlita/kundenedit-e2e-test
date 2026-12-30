import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';

const geheim = process.env.APP_SECRET || '';
if (geheim.length < 32) throw new Error('APP_SECRET fehlt oder ist kürzer als 32 Zeichen');
const ableiten = zweck => crypto.createHmac('sha256', geheim).update(zweck).digest();
const siegelKey = ableiten('totp-verschluesselung');

export const zufall = () => crypto.randomBytes(32).toString('base64url');
export const fingerabdruck = t => crypto.createHash('sha256').update(t).digest('hex');
export const stempel = (zweck, t) => crypto.createHmac('sha256', ableiten(zweck)).update(t).digest('base64url');
export function gleich(a, b) {
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
}

const scrypt = promisify(crypto.scrypt);
const kosten = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
export async function passwortHash(passwort) {
  const salz = crypto.randomBytes(16);
  return salz.toString('base64') + ':' + (await scrypt(passwort.normalize('NFKC'), salz, 32, kosten)).toString('base64');
}
const attrappe = await passwortHash(zufall());
// Rechnet auch ohne Konto, damit die Antwortzeit nicht verrät, ob es eine Adresse gibt.
export async function passwortStimmt(passwort, hash) {
  const [salz, soll] = (hash || attrappe).split(':').map(t => Buffer.from(t, 'base64'));
  const ist = await scrypt(passwort.normalize('NFKC'), salz, 32, kosten);
  return crypto.timingSafeEqual(ist, soll) && !!hash;
}

export function versiegeln(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', siegelKey, iv);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function entsiegeln(text) {
  const b = Buffer.from(text, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', siegelKey, b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const totpGeheimnis = () => Array.from(crypto.randomBytes(32), b => alphabet[b & 31]).join('');
export function totpCode(geheimnis, schritt) {
  let bits = ''; for (const z of geheimnis) bits += alphabet.indexOf(z).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const zaehler = Buffer.alloc(8); zaehler.writeBigUInt64BE(BigInt(schritt));
  const h = crypto.createHmac('sha1', key).update(zaehler).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Liefert den passenden Zeitschritt oder 0. Ein schon benutzter Schritt gilt nicht noch einmal.
export function totpPruefen(geheimnis, code, letzter = 0) {
  const c = String(code).replace(/\s/g, ''), jetzt = Math.floor(Date.now() / 30000);
  for (const s of [jetzt, jetzt - 1, jetzt + 1]) if (s > letzter && gleich(totpCode(geheimnis, s), c)) return s;
  return 0;
}

// Zählt zuerst und prüft dann, damit parallele Anfragen die Grenze nicht unterlaufen.
export async function zuViele(schluessel, grenze, minuten) {
  const k = stempel('versuch', schluessel);
  await q('insert into versuch (schluessel) values ($1)', [k]);
  const [{ n }] = await q("select count(*) n from versuch where schluessel = $1 and am > now() - $2 * interval '1 minute'", [k, minuten]);
  if (Math.random() < 0.02) await q("delete from versuch where am < now() - interval '1 day'");
  return n > grenze;
}
export const versucheLoeschen = schluessel => q('delete from versuch where schluessel = $1', [stempel('versuch', schluessel)]);
