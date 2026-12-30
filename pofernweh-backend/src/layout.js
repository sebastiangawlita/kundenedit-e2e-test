import { html } from './html.js';
import { STATUS } from './bestellung.js';

const kopf = titel => html`<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titel} · PoFernweh</title><link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/stil.css"><script src="/seite.js" defer></script></head>`;
const marke = html`<img src="/tag.svg" alt="" width="30" height="33"><span>PoFernweh</span>`;
const doctype = inhalt => '<!doctype html>\n' + inhalt;
export const hinweis = (text, art = 'fehler') => text && html`<p class="meldung ${art}" role="${art === 'fehler' ? 'alert' : 'status'}">${text}</p>`;

const menue = {
  admin: [['/', 'Übersicht'], ['/bestellungen', 'Bestellungen'], ['/kunden', 'Kunden'], ['/partner', 'Partner'], ['/produkte', 'Produkte'], ['/rechnungen', 'Rechnungen'], ['/nachrichten', 'Nachrichten'], ['/einstellungen', 'Einstellungen']],
  partner: [['/', 'Übersicht'], ['/bestellungen', 'Bestellungen'], ['/kunden', 'Kunden'], ['/produkte', 'Produkte'], ['/rechnungen', 'Rechnungen'], ['/unternehmen', 'Unternehmen']],
};
export function seite(ctx, titel, inhalt) {
  const n = ctx.nutzer, hier = ctx.url.pathname;
  return doctype(html`<html lang="de">${kopf(titel)}<body><a class="sprung" href="#inhalt">Zum Inhalt springen</a>
<header class="oben"><a class="marke" href="/">${marke}</a><span class="rolle">${n.rolle === 'admin' ? 'Verwaltung' : 'Partnerbereich'}</span>
<nav aria-label="Hauptmenü">${menue[n.rolle].map(([ziel, text]) => { const an = ziel === '/' ? hier === '/' : hier.startsWith(ziel); return html`<a href="${ziel}" ${an ? html`aria-current="page"` : ''}>${text}</a>`; })}</nav>
<div class="wer"><a href="/konto">${n.name}</a><form method="post" action="/abmelden"><button class="link">Abmelden</button></form></div></header>
<main id="inhalt">${ctx.meldung && hinweis(ctx.meldung.text, ctx.meldung.art)}<h1>${titel}</h1>${inhalt}</main></body></html>`);
}
export const einfach = (titel, inhalt, breit = false) => doctype(html`<html lang="de">${kopf(titel)}<body class="einfach"><main id="inhalt" class="${breit ? 'breit' : ''}"><p class="marke">${marke}</p><h1>${titel}</h1>${inhalt}</main></body></html>`);

export const feld = (name, text, wert = '', o = {}) => html`<label class="feld ${o.breit ? 'breit' : ''}"><span>${text}</span>${o.mehr
  ? html`<textarea name="${name}" rows="${o.mehr}" maxlength="${o.max || 5000}" ${o.pflicht ? html`required` : ''}>${wert}</textarea>`
  : html`<input name="${name}" type="${o.art || 'text'}" value="${wert}" maxlength="${o.max || 300}" ${o.pflicht ? html`required` : ''} ${o.auto ? html`autocomplete="${o.auto}"` : ''} ${o.zahl ? html`inputmode="${o.zahl}"` : ''} ${o.fokus ? html`autofocus` : ''}>`}${o.hilfe && html`<small>${o.hilfe}</small>`}</label>`;
export const wahl = (name, text, optionen, wert) => html`<label class="feld"><span>${text}</span><select name="${name}">${optionen.map(([w, t]) => html`<option value="${w}" ${String(w) === String(wert ?? '') ? html`selected` : ''}>${t}</option>`)}</select></label>`;
export const haken = (name, text, an, pflicht) => html`<label class="haken"><input type="checkbox" name="${name}" value="1" ${an ? html`checked` : ''} ${pflicht ? html`required` : ''}><span>${text}</span></label>`;
export const status = s => html`<span class="status s-${s}">${STATUS[s]}</span>`;
export const leer = text => html`<p class="leer">${text}</p>`;
// spalten: [Überschrift, Zelle(zeile), 'r' für rechtsbündig]
export const tabelle = (spalten, zeilen) => html`<div class="tabelle" tabindex="0" role="region" aria-label="Tabelle"><table><thead><tr>${spalten.map(([t, , r]) => html`<th scope="col" class="${r || ''}">${t}</th>`)}</tr></thead><tbody>${zeilen.map(z => html`<tr>${spalten.map(([, f, r]) => html`<td class="${r || ''}">${f(z)}</td>`)}</tr>`)}</tbody></table></div>`;
export const seitenzahl = req => Math.min(1000, Math.max(1, parseInt(req.url.searchParams.get('seite'), 10) || 1));
export const PRO_SEITE = 50;
export function blaettern(ctx, mehr) {
  const s = seitenzahl(ctx), ziel = n => { const p = new URLSearchParams(ctx.url.searchParams); p.set('seite', n); return '?' + p; };
  return (s > 1 || mehr) && html`<nav class="blaettern" aria-label="Seiten">${s > 1 && html`<a href="${ziel(s - 1)}">Neuere</a>`}<span>Seite ${s}</span>${mehr && html`<a href="${ziel(s + 1)}">Ältere</a>`}</nav>`;
}
