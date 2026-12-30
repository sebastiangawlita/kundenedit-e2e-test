// html`…` maskiert jeden eingesetzten Wert. Nur Ergebnisse von html`…` selbst bleiben unverändert.
class Roh { constructor(text) { this.text = text; } toString() { return this.text; } }
const zeichen = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const wert = w => w instanceof Roh ? w.text
  : Array.isArray(w) ? w.map(wert).join('')
  : w === null || w === undefined || w === false || w === true ? ''
  : String(w).replace(/[&<>"']/g, z => zeichen[z]);
export const html = (teile, ...werte) => new Roh(teile.reduce((text, teil, i) => text + wert(werte[i - 1]) + teil));

const zone = 'Europe/Berlin';
const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = cent => euroFormat.format((cent || 0) / 100);
export const betrag = cent => ((cent || 0) / 100).toFixed(2).replace('.', ',');
export const prozent = bp => (bp / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' %';
export const zeit = d => d ? new Date(d).toLocaleString('de-DE', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }) : '';
export const tag = d => !d ? '' : typeof d === 'string' ? d.split('-').reverse().join('.')
  : d.toLocaleDateString('de-DE', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric' });
export const monatName = m => new Date(m.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const monatKurz = m => new Date(m.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'short', timeZone: 'UTC' });
export const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: zone });
export const monatPlus = (m, n) => { const d = new Date(m.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

// Fehler, deren Text der Nutzer sehen darf.
export class Eingabefehler extends Error {}
export class NichtGefunden extends Error {}

export function cent(text, feld = 'Betrag') {
  const t = String(text ?? '').trim().replace(/\s|€/g, '');
  const ok = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d{1,7}([,.]\d{1,2})?$/.test(t);
  if (!ok) throw new Eingabefehler(feld + ': Bitte einen Betrag wie 79,90 eintragen.');
  const punktIstTausender = /^\d{1,3}(\.\d{3})+/.test(t);
  const [euroTeil, rest = ''] = (punktIstTausender ? t.replaceAll('.', '') : t.replace('.', ',')).split(',');
  const summe = Number(euroTeil) * 100 + Number(rest.padEnd(2, '0'));
  if (summe > 10_000_000) throw new Eingabefehler(feld + ': Der Betrag ist zu hoch.');
  return summe;
}
export function ganz(text, feld, min, max) {
  const t = String(text ?? '').trim();
  if (!/^\d{1,9}$/.test(t) || +t < min || +t > max) throw new Eingabefehler(`${feld}: Bitte eine ganze Zahl von ${min} bis ${max} eintragen.`);
  return +t;
}
export const istEmail = t => /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;.]{2,}$/.test(t) && t.length <= 200;
export function webadresse(text, feld) {
  const t = String(text ?? '').trim();
  if (!t) return '';
  try { const u = new URL(t); if (u.protocol === 'https:') return u.href; } catch { /* unten gemeldet */ }
  throw new Eingabefehler(feld + ': Bitte eine vollständige Adresse eintragen, die mit https:// beginnt.');
}
