import { q } from './db.js';
import { html, Eingabefehler, NichtGefunden } from './html.js';
import { fingerabdruck } from './sicherheit.js';
import { seite, einfach } from './layout.js';
import zugang from './seiten/zugang.js';
import uebersicht from './seiten/uebersicht.js';
import bestellungen from './seiten/bestellungen.js';
import produkte from './seiten/produkte.js';
import partner from './seiten/partner.js';
import rechnungen from './seiten/rechnungen.js';
import verwaltung from './seiten/verwaltung.js';
import shop from './seiten/shop.js';
import widerruf from './seiten/widerruf.js';

// Route: [Methode, Pfad mit :id, wer, Funktion]. wer: 'alle', 'halb' (Passwort ja, Code fehlt), 'nutzer', 'admin', 'partner'
const routen = [zugang, uebersicht, bestellungen, produkte, partner, rechnungen, verwaltung, shop, widerruf].flat().map(([methode, pfad, wer, fn]) => {
  if (!['alle', 'halb', 'nutzer', 'admin', 'partner'].includes(wer)) throw new Error('Unbekannte Berechtigung bei ' + pfad);
  return { methode, wer, fn, zahlen: [...pfad.matchAll(/:(id|wort)/g)].map(m => m[1] === 'id'), muster: new RegExp('^' + pfad.replace(/:id/g, '(\\d{1,15})').replace(/:wort/g, '([A-Za-z0-9_-]{1,100})') + '$') };
});
const maxBody = 4_200_000, zielMuster = /^\/(bestellungen|rechnungen)\/\d{1,15}$/;
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));

async function formular(req) {
  // Bewusst über Ereignisse: Vercel ersetzt bei eingeschalteten Helfern nur diese, nicht "for await".
  const teile = await new Promise((fertig, fehler) => {
    const t = []; let laenge = 0;
    req.on('data', s => { laenge += s.length; if (laenge <= maxBody) t.push(s); });
    req.on('end', () => laenge > maxBody ? fehler(new Eingabefehler('Die Datei ist zu groß. Erlaubt sind 4 MB.')) : fertig(t));
    req.on('error', fehler);
  });
  const art = req.headers['content-type'] || '';
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/.test(art)) return new FormData();
  try { return await new Response(Buffer.concat(teile), { headers: { 'Content-Type': art } }).formData(); }
  catch { throw new Eingabefehler('Das Formular kam unvollständig an. Bitte noch einmal senden.'); }
}
async function sitzungLaden(token) {
  if (!token) return null;
  const [s] = await q(`update sitzung s set zuletzt_am = now() from nutzer n where s.token = $1 and n.id = s.nutzer_id and n.aktiv
    and s.zuletzt_am > now() - interval '12 hours' and s.erstellt_am > now() - case when s.voll then interval '7 days' else interval '15 minutes' end
    returning s.voll, s.token, n.id, n.email, n.name, n.rolle, n.partner_id, n.totp_aktiv`, [fingerabdruck(token)]);
  return s || null;
}

export async function behandeln(req, res) {
  const setzen = [];
  const ende = (status, inhalt, kopf = {}) => {
    if (setzen.length) res.setHeader('Set-Cookie', setzen);
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...kopf });
    res.end(req.method === 'HEAD' ? undefined : inhalt);
  };
  for (const [k, v] of Object.entries({
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000',
  })) res.setHeader(k, v);
  let ctx;
  try {
    const sicher = !!process.env.VERCEL || req.headers['x-forwarded-proto'] === 'https', host = req.headers.host || 'localhost';
    const url = new URL((sicher ? 'https://' : 'http://') + host + (req.url.startsWith('/') ? req.url : '/')), name = (sicher ? '__Host-' : '') + 'pf', kekse = cookies(req);
    const keks = (n, w, alter) => setzen.push(`${n}=${w}; Path=/; HttpOnly; SameSite=Lax${sicher ? '; Secure' : ''}${alter === undefined ? '' : '; Max-Age=' + alter}`);
    ctx = {
      req, url, basis: process.env.APP_URL || url.origin,
      ip: String((!process.env.LOKAL && req.headers['x-real-ip']) || req.socket?.remoteAddress || ''),
      anmelden: token => keks(name, token), abmelden: () => keks(name, '', 0),
      melden: (text, art = 'ok') => keks('pf_meldung', encodeURIComponent(art + '|' + text), 60),
    };
    if (kekse.pf_meldung) { try { const [art, ...t] = decodeURIComponent(kekse.pf_meldung).split('|'); ctx.meldung = { art: art === 'fehler' ? 'fehler' : 'ok', text: t.join('|').slice(0, 400) }; } catch { /* unlesbar */ } }
    ctx.weiter = ziel => ({ ziel });
    ctx.seite = (titel, inhalt, status) => { if (kekse.pf_meldung) keks('pf_meldung', '', 0); return { status, html: seite(ctx, titel, inhalt) }; };
    // Wer aus einer E-Mail kommt, landet nach der Anmeldung bei seiner Bestellung oder Rechnung.
    ctx.nachAnmeldung = () => { keks('pf_ziel', '', 0); const z = decodeURIComponent(kekse.pf_ziel || ''); return ctx.weiter(zielMuster.test(z) ? z : '/'); };

    const post = req.method === 'POST';
    if (!post && !['GET', 'HEAD'].includes(req.method)) return ende(405, 'Nicht erlaubt');
    // Formulare nimmt der Server nur von der eigenen Seite an.
    if (post && req.headers.origin !== url.origin) return ende(403, String(einfach('Nicht erlaubt', html`<p>Diese Anfrage kam nicht von unserer Seite. Bitte lade die Seite neu und versuche es noch einmal.</p>`)));

    const treffer = routen.map(r => ({ r, m: r.muster.exec(url.pathname) })).find(({ r, m }) => m && r.methode === (post ? 'POST' : 'GET'));
    if (!treffer) throw new NichtGefunden();
    const { wer, fn } = treffer.r;
    const n = ctx.nutzer = await sitzungLaden(kekse[name]);
    if (wer !== 'alle') {
      if (!n) { if (!post && zielMuster.test(url.pathname)) keks('pf_ziel', encodeURIComponent(url.pathname), 1800); return ende(303, '', { Location: '/anmelden' }); }
      if (!n.voll && wer !== 'halb') return ende(303, '', { Location: n.totp_aktiv ? '/code' : '/zwei-faktor' });
      if (n.voll && wer === 'halb') return ende(303, '', { Location: '/' });
      if ((wer === 'admin' || wer === 'partner') && n.rolle !== wer) throw new NichtGefunden();
    }
    // partnerId ist der Mandantenfilter: null = PoFernweh sieht alles, sonst nur die Daten dieses Partners.
    ctx.admin = !!n?.voll && n.rolle === 'admin';
    ctx.partnerId = ctx.admin ? null : n?.partner_id ?? -1;
    const p = treffer.m.slice(1).map((t, i) => treffer.r.zahlen[i] ? Number(t) : t);
    if (post) { ctx.daten = await formular(req); ctx.f = k => { const w = ctx.daten.get(k); return typeof w === 'string' ? w.trim().slice(0, 5000) : ''; }; }
    const antwort = await fn(ctx, ...p);
    if (antwort.ziel) return ende(303, '', { Location: antwort.ziel });
    if (antwort.datei !== undefined) return ende(200, antwort.datei, antwort.kopf);
    return ende(antwort.status || 200, String(antwort.html));
  } catch (fehler) {
    if (fehler instanceof NichtGefunden) return ende(404, String(einfach('Nicht gefunden', html`<p>Diese Seite gibt es nicht, oder du hast keinen Zugriff darauf.</p><p><a href="/">Zur Übersicht</a></p>`)));
    if (fehler instanceof Eingabefehler) {
      let zurueck = ''; try { const r = new URL(req.headers.referer); if (r.host === req.headers.host) zurueck = r.pathname + r.search; } catch { /* ohne Herkunft */ }
      if (zurueck && ctx && req.method === 'POST') { ctx.melden(fehler.message, 'fehler'); return ende(303, '', { Location: zurueck }); }
      return ende(422, String(einfach('Das hat nicht geklappt', html`<p>${fehler.message}</p>`)));
    }
    console.error(req.method, (req.url || '').split('?')[0], fehler);
    return ende(500, String(einfach('Da ist etwas schiefgegangen', html`<p>Der Fehler liegt bei uns. Bitte versuche es gleich noch einmal.</p>`)));
  }
}
