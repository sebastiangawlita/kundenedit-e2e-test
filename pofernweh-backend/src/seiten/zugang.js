import QRCode from 'qrcode';
import { q, tx } from '../db.js';
import { html, Eingabefehler, NichtGefunden, istEmail } from '../html.js';
import { einfach, feld, hinweis } from '../layout.js';
import * as s from '../sicherheit.js';

const antwort = (titel, inhalt, status) => ({ status, html: einfach(titel, inhalt) });
const passwortHinweis = 'Mindestens 12 Zeichen. Am besten von einem Passwortmanager erzeugen lassen.';
function neuesPasswort(ctx) {
  const p = String(ctx.daten.get('passwort') ?? '');
  if (p.length < 12 || p.length > 200) throw new Eingabefehler('Das Passwort braucht mindestens 12 Zeichen.');
  if (p !== String(ctx.daten.get('passwort2') ?? '')) throw new Eingabefehler('Die beiden Passwörter sind nicht gleich.');
  return p;
}
const neueSitzung = async (ctx, nutzerId, voll) => {
  const token = s.zufall();
  await q("delete from sitzung where zuletzt_am < now() - interval '1 day' or erstellt_am < now() - interval '8 days'");
  await q('insert into sitzung (token, nutzer_id, voll) values ($1,$2,$3)', [s.fingerabdruck(token), nutzerId, voll]);
  ctx.anmelden(token);
};
export async function zugangslink(dbq, nutzerId, basis) {
  const token = s.zufall();
  await dbq('delete from zugangslink where nutzer_id = $1', [nutzerId]);
  await dbq("insert into zugangslink (token, nutzer_id, gueltig_bis) values ($1,$2, now() + interval '3 days')", [s.fingerabdruck(token), nutzerId]);
  return `${basis}/zugang/${token}`;
}

const anmeldeForm = (fehler, email = '') => antwort('Anmelden', html`${hinweis(fehler)}<form method="post" class="stapel">
${feld('email', 'E-Mail', email, { art: 'email', auto: 'username', pflicht: true, fokus: true })}${feld('passwort', 'Passwort', '', { art: 'password', auto: 'current-password', pflicht: true })}
<button class="knopf">Anmelden</button></form><p class="klein">Passwort vergessen? PoFernweh schickt dir einen neuen Zugangslink.</p>`, fehler ? 422 : 200);
const codeForm = fehler => antwort('Code eingeben', html`${hinweis(fehler)}<p>Öffne deine Authenticator-App und gib den sechsstelligen Code für PoFernweh ein.</p><form method="post" class="stapel">
${feld('code', 'Code', '', { auto: 'one-time-code', zahl: 'numeric', max: 7, pflicht: true, fokus: true })}<button class="knopf">Weiter</button></form><form method="post" action="/abmelden"><button class="link">Abbrechen</button></form>`, fehler ? 422 : 200);
async function zweiFaktorForm(ctx, fehler) {
  const [n] = await q('select totp from nutzer where id = $1', [ctx.nutzer.id]);
  let geheimnis = n.totp && s.entsiegeln(n.totp);
  if (!geheimnis) { // Zwei offene Fenster müssen denselben Schlüssel zeigen.
    await q('update nutzer set totp = $2 where id = $1 and totp is null', [ctx.nutzer.id, s.versiegeln(s.totpGeheimnis())]);
    geheimnis = s.entsiegeln((await q('select totp from nutzer where id = $1', [ctx.nutzer.id]))[0].totp);
  }
  const bild = await QRCode.toDataURL(`otpauth://totp/PoFernweh:${encodeURIComponent(ctx.nutzer.email)}?secret=${geheimnis}&issuer=PoFernweh`, { margin: 1, width: 220 });
  return antwort('Zweite Sicherung einrichten', html`${hinweis(fehler)}<p>Hier liegen Kundendaten. Deshalb braucht jede Anmeldung zusätzlich einen Code vom Handy.</p>
<ol><li>Öffne eine Authenticator-App, zum Beispiel Google Authenticator oder die Passwörter-App von Apple.</li><li>Scanne den QR-Code.</li><li>Gib den angezeigten Code ein.</li></ol>
<img class="qr" src="${bild}" width="220" height="220" alt="QR-Code für die Authenticator-App"><p class="klein">Scannen geht nicht? Schlüssel zum Eintippen: <code>${geheimnis.match(/.{4}/g).join(' ')}</code></p>
<form method="post" class="stapel">${feld('code', 'Code', '', { auto: 'one-time-code', zahl: 'numeric', max: 7, pflicht: true })}<button class="knopf">Einrichten</button></form>`, fehler ? 422 : 200);
}
async function codeAnnehmen(ctx) {
  const n = ctx.nutzer;
  if (await s.zuViele('code:' + n.id, 8, 15)) return 'Zu viele Versuche. Bitte warte 15 Minuten.';
  const [z] = await q('select totp, totp_schritt from nutzer where id = $1', [n.id]);
  const schritt = z.totp && s.totpPruefen(s.entsiegeln(z.totp), ctx.f('code'), z.totp_schritt);
  const [ok] = schritt ? await q('update nutzer set totp_schritt = $2, totp_aktiv = true, letzter_login = now() where id = $1 and totp_schritt < $2 returning id', [n.id, schritt]) : [];
  if (!ok) return 'Der Code stimmt nicht oder wurde schon benutzt. Warte auf den nächsten Code und versuche es noch einmal.';
  await s.versucheLoeschen('code:' + n.id); await s.versucheLoeschen(`login:${n.email}:${ctx.ip}`);
  await q('delete from sitzung where token = $1', [n.token]);
  await neueSitzung(ctx, n.id, true);
  return null;
}
async function linkLaden(token) {
  const [n] = await q('select n.id, n.name, n.email from zugangslink z join nutzer n on n.id = z.nutzer_id where z.token = $1 and z.gueltig_bis > now() and n.aktiv', [s.fingerabdruck(token)]);
  return n;
}
const linkAbgelaufen = () => antwort('Link abgelaufen', html`<p>Dieser Link wurde schon benutzt oder ist älter als drei Tage. PoFernweh schickt dir gern einen neuen.</p><p><a href="/anmelden">Zur Anmeldung</a></p>`, 410);
const linkForm = (n, fehler) => antwort('Passwort festlegen', html`${hinweis(fehler)}<p>Hallo ${n.name}, lege hier dein Passwort für ${n.email} fest.</p><form method="post" class="stapel">
<input type="hidden" name="email" autocomplete="username" value="${n.email}">${feld('passwort', 'Neues Passwort', '', { art: 'password', auto: 'new-password', pflicht: true, hilfe: passwortHinweis })}${feld('passwort2', 'Passwort wiederholen', '', { art: 'password', auto: 'new-password', pflicht: true })}<button class="knopf">Speichern</button></form>`, fehler ? 422 : 200);
const adminDa = async (dbq = q) => (await dbq("select 1 from nutzer where rolle = 'admin' limit 1")).length > 0;
const einrichtForm = (ctx, fehler) => antwort('PoFernweh einrichten', html`${hinweis(fehler)}<p>Lege das erste Konto für die Verwaltung an. Diese Seite schließt sich danach von selbst.</p><form method="post" class="stapel">
${feld('einrichtungscode', 'Einrichtungscode (SETUP_CODE)', '', { art: 'password', pflicht: true, auto: 'off' })}${feld('name', 'Dein Name', ctx.f?.('name') || '', { pflicht: true, auto: 'name' })}${feld('email', 'E-Mail', ctx.f?.('email') || '', { art: 'email', auto: 'username', pflicht: true })}
${feld('passwort', 'Passwort', '', { art: 'password', auto: 'new-password', pflicht: true, hilfe: passwortHinweis })}${feld('passwort2', 'Passwort wiederholen', '', { art: 'password', auto: 'new-password', pflicht: true })}<button class="knopf">Konto anlegen</button></form>`, fehler ? 422 : 200);
const kontoSeite = (ctx, fehler) => ctx.seite('Dein Konto', html`${hinweis(fehler)}<section class="karte"><p><b>${ctx.nutzer.name}</b><br>${ctx.nutzer.email}</p></section>
<section class="karte schmal"><h2>Passwort ändern</h2><form method="post" class="stapel">${feld('alt', 'Bisheriges Passwort', '', { art: 'password', auto: 'current-password', pflicht: true })}${feld('passwort', 'Neues Passwort', '', { art: 'password', auto: 'new-password', pflicht: true, hilfe: passwortHinweis })}${feld('passwort2', 'Neues Passwort wiederholen', '', { art: 'password', auto: 'new-password', pflicht: true })}<button class="knopf">Passwort ändern</button></form><p class="klein">Danach sind alle anderen Geräte abgemeldet.</p></section>`, fehler ? 422 : 200);
const abfangen = async (arbeit, zeigen) => { try { return await arbeit(); } catch (e) { if (e instanceof Eingabefehler) return zeigen(e.message); throw e; } };

export default [
  ['GET', '/anmelden', 'alle', async ctx => ctx.nutzer?.voll ? ctx.weiter('/') : (await adminDa()) ? anmeldeForm() : ctx.weiter('/einrichten')],
  ['POST', '/anmelden', 'alle', async ctx => {
    const email = ctx.f('email').toLowerCase(), passwort = String(ctx.daten.get('passwort') ?? '').slice(0, 200);
    if (await s.zuViele('ip:' + ctx.ip, 40, 15) || await s.zuViele(`login:${email}:${ctx.ip}`, 10, 15) || await s.zuViele('konto-login:' + email, 100, 15)) return anmeldeForm('Zu viele Versuche. Bitte warte 15 Minuten.', email);
    const [n] = await q('select id, passwort from nutzer where email = $1 and aktiv', [email]);
    if (!await s.passwortStimmt(passwort, n?.passwort)) return anmeldeForm('E-Mail oder Passwort stimmt nicht.', email);
    await neueSitzung(ctx, n.id, false);
    return ctx.weiter('/code');
  }],
  ['GET', '/code', 'halb', ctx => ctx.nutzer.totp_aktiv ? codeForm() : ctx.weiter('/zwei-faktor')],
  ['POST', '/code', 'halb', async ctx => { if (!ctx.nutzer.totp_aktiv) return ctx.weiter('/zwei-faktor'); const f = await codeAnnehmen(ctx); return f ? codeForm(f) : ctx.nachAnmeldung(); }],
  ['GET', '/zwei-faktor', 'halb', ctx => ctx.nutzer.totp_aktiv ? ctx.weiter('/code') : zweiFaktorForm(ctx)],
  ['POST', '/zwei-faktor', 'halb', async ctx => { if (ctx.nutzer.totp_aktiv) return ctx.weiter('/code'); const f = await codeAnnehmen(ctx); return f ? zweiFaktorForm(ctx, f) : ctx.nachAnmeldung(); }],
  ['POST', '/abmelden', 'alle', async ctx => { if (ctx.nutzer) await q('delete from sitzung where token = $1', [ctx.nutzer.token]); ctx.abmelden(); return ctx.weiter('/anmelden'); }],
  ['GET', '/zugang/:wort', 'alle', async (ctx, token) => { const n = await linkLaden(String(token)); return n ? linkForm(n) : linkAbgelaufen(); }],
  ['POST', '/zugang/:wort', 'alle', async (ctx, token) => {
    const n = await linkLaden(String(token)); if (!n) return linkAbgelaufen();
    return abfangen(async () => {
      const hash = await s.passwortHash(neuesPasswort(ctx));
      const ok = await tx(async t => {
        if (!(await t('delete from zugangslink where token = $1 returning token', [s.fingerabdruck(String(token))])).length) return false;
        await t('update nutzer set passwort = $2 where id = $1', [n.id, hash]);
        await t('delete from sitzung where nutzer_id = $1', [n.id]);
        return true;
      });
      if (!ok) return linkAbgelaufen();
      await neueSitzung(ctx, n.id, false);
      return ctx.weiter('/code');
    }, f => linkForm(n, f));
  }],
  ['GET', '/einrichten', 'alle', async ctx => { if (await adminDa()) throw new NichtGefunden(); return einrichtForm(ctx); }],
  ['POST', '/einrichten', 'alle', async ctx => {
    if (await adminDa()) throw new NichtGefunden();
    return abfangen(async () => {
      if (await s.zuViele('einrichten:' + ctx.ip, 10, 60)) throw new Eingabefehler('Zu viele Versuche. Bitte warte eine Stunde.');
      const soll = process.env.SETUP_CODE || '';
      if (soll.length < 16) throw new Eingabefehler('Auf dem Server fehlt SETUP_CODE (mindestens 16 Zeichen).');
      if (!s.gleich(ctx.f('einrichtungscode'), soll)) throw new Eingabefehler('Der Einrichtungscode stimmt nicht.');
      const email = ctx.f('email').toLowerCase();
      if (!ctx.f('name') || !istEmail(email)) throw new Eingabefehler('Bitte Name und eine gültige E-Mail eintragen.');
      const hash = await s.passwortHash(neuesPasswort(ctx));
      const id = await tx(async t => {
        await t('select pg_advisory_xact_lock(4712)');
        if (await adminDa(t)) throw new NichtGefunden();
        return (await t("insert into nutzer (email, name, rolle, passwort) values ($1,$2,'admin',$3) returning id", [email, ctx.f('name'), hash]))[0].id;
      });
      await neueSitzung(ctx, id, false);
      return ctx.weiter('/zwei-faktor');
    }, f => einrichtForm(ctx, f));
  }],
  ['GET', '/konto', 'nutzer', ctx => kontoSeite(ctx)],
  ['POST', '/konto', 'nutzer', ctx => abfangen(async () => {
    if (await s.zuViele('konto:' + ctx.nutzer.id, 10, 15)) throw new Eingabefehler('Zu viele Versuche. Bitte warte 15 Minuten.');
    const [n] = await q('select passwort from nutzer where id = $1', [ctx.nutzer.id]);
    if (!await s.passwortStimmt(String(ctx.daten.get('alt') ?? '').slice(0, 200), n.passwort)) throw new Eingabefehler('Das bisherige Passwort stimmt nicht.');
    await q('update nutzer set passwort = $2 where id = $1', [ctx.nutzer.id, await s.passwortHash(neuesPasswort(ctx))]);
    await q('delete from sitzung where nutzer_id = $1 and token <> $2', [ctx.nutzer.id, ctx.nutzer.token]);
    ctx.melden('Dein Passwort ist geändert.');
    return ctx.weiter('/konto');
  }, f => kontoSeite(ctx, f))],
];
