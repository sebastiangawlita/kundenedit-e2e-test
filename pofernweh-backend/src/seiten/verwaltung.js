import { q } from '../db.js';
import { html, zeit, ganz, istEmail, webadresse, Eingabefehler } from '../html.js';
import { feld, haken, leer, tabelle, hinweis } from '../layout.js';
import { mailAktiv, senden } from '../mail.js';

export const protokoll = (ctx, text, dbq = q, partnerId = ctx.partnerId > 0 ? ctx.partnerId : null) => dbq('insert into protokoll (nutzer_id, partner_id, text) values ($1,$2,$3)', [ctx.nutzer.id, partnerId, text.slice(0, 500)]);
const felder = ['firma', 'anschrift', 'register', 'vertreter', 'email', 'steuernummer', 'bank', 'nutzungsbedingungen_url', 'datenschutz_url', 'impressum_url'];
// Ohne diese Angaben darf die Bestellseite nicht öffnen.
export function fehltFuerStart(e) {
  const fehlt = [['firma', 'Firma'], ['anschrift', 'Anschrift'], ['email', 'E-Mail'], ['nutzungsbedingungen_url', 'Link zu den Nutzungsbedingungen'], ['datenschutz_url', 'Link zum Datenschutz'], ['impressum_url', 'Link zum Impressum']].filter(([f]) => !e[f]).map(([, n]) => n);
  if (!mailAktiv()) fehlt.push('E-Mail-Versand (MAIL_API_KEY und MAIL_ABSENDER auf dem Server)');
  return fehlt;
}
async function einstellungen(ctx, fehler, werte) {
  const [alt] = await q('select * from einstellung'), e = { ...alt, ...werte }, fehlt = fehltFuerStart(alt);
  const verlauf = await q('select p.*, n.name, pa.firma from protokoll p left join nutzer n on n.id = p.nutzer_id left join partner pa on pa.id = p.partner_id order by p.id desc limit 40');
  return ctx.seite('Einstellungen', html`${hinweis(fehler)}<section class="karte"><h2>Bestellungen sind ${alt.bestellungen_offen ? 'offen' : 'geschlossen'}</h2>${fehlt.length > 0 && html`<p>Vor dem Öffnen fehlt noch: ${fehlt.join(', ')}.</p>`}<form method="post" action="/einstellungen/start" data-frage="${alt.bestellungen_offen ? 'Bestellungen schließen?' : 'Bestellungen öffnen? Ab dann können echte Kunden kaufen.'}"><input type="hidden" name="offen" value="${alt.bestellungen_offen ? '' : '1'}"><button class="knopf ${alt.bestellungen_offen ? 'zweit' : ''}" ${!alt.bestellungen_offen && fehlt.length ? html`disabled` : ''}>${alt.bestellungen_offen ? 'Schließen' : 'Öffnen'}</button></form></section>
<form method="post" class="karte felder"><fieldset><legend>Deine Firma auf Rechnungen</legend>${feld('firma', 'Firma mit Rechtsform', e.firma)}${feld('anschrift', 'Anschrift in einer Zeile', e.anschrift)}${feld('vertreter', 'Vertreten durch', e.vertreter)}${feld('register', 'Register und Nummer', e.register)}${feld('steuernummer', 'Steuernummer oder EIN', e.steuernummer)}${feld('email', 'E-Mail', e.email, { art: 'email' })}${feld('bank', 'Bankverbindung', e.bank, { hilfe: 'Zum Beispiel: IBAN, BIC und Name der Bank' })}${feld('zahlungsziel_tage', 'Zahlungsziel in Tagen', e.zahlungsziel_tage, { zahl: 'numeric', pflicht: true })}</fieldset>
<fieldset><legend>Links auf der Bestellseite</legend>${feld('nutzungsbedingungen_url', 'Nutzungsbedingungen', e.nutzungsbedingungen_url, { art: 'url' })}${feld('datenschutz_url', 'Datenschutz', e.datenschutz_url, { art: 'url' })}${feld('impressum_url', 'Impressum', e.impressum_url, { art: 'url' })}</fieldset><button class="knopf">Speichern</button></form>
<section class="karte"><h2>Protokoll</h2>${verlauf.length ? tabelle([['Zeit', p => zeit(p.am)], ['Wer', p => p.name], ['Partner', p => p.firma || '–'], ['Was', p => p.text]], verlauf) : leer('Noch keine Einträge.')}</section>`, fehler ? 422 : 200);
}

export default [
  ['GET', '/einstellungen', 'admin', ctx => einstellungen(ctx)],
  ['POST', '/einstellungen', 'admin', async ctx => {
    const e = Object.fromEntries([...felder, 'zahlungsziel_tage'].map(f => [f, ctx.f(f).slice(0, 300)]));
    try {
      if (e.email && !istEmail(e.email)) throw new Eingabefehler('Die E-Mail sieht nicht richtig aus.');
      for (const [f, n] of [['nutzungsbedingungen_url', 'Nutzungsbedingungen'], ['datenschutz_url', 'Datenschutz'], ['impressum_url', 'Impressum']]) e[f] = webadresse(e[f], n);
      const ziel = ganz(e.zahlungsziel_tage, 'Zahlungsziel', 0, 90), [alt] = await q('select bestellungen_offen from einstellung');
      if (alt.bestellungen_offen && fehltFuerStart(e).length) throw new Eingabefehler('Solange Bestellungen offen sind, dürfen diese Angaben nicht fehlen: ' + fehltFuerStart(e).join(', ') + '.');
      await q(`update einstellung set ${felder.map((f, i) => `${f} = $${i + 2}`).join(', ')}, zahlungsziel_tage = $1`, [ziel, ...felder.map(f => e[f])]);
    } catch (f) { if (f instanceof Eingabefehler) return einstellungen(ctx, f.message, e); throw f; }
    await protokoll(ctx, 'Einstellungen geändert');
    ctx.melden('Gespeichert.');
    return ctx.weiter('/einstellungen');
  }],
  ['POST', '/einstellungen/start', 'admin', async ctx => {
    const [e] = await q('select * from einstellung'), fehlt = fehltFuerStart(e), auf = ctx.f('offen') === '1';
    if (auf && fehlt.length) throw new Eingabefehler('Es fehlen noch Angaben: ' + fehlt.join(', ') + '.');
    await q('update einstellung set bestellungen_offen = $1', [auf]);
    await protokoll(ctx, auf ? 'Bestellungen geöffnet' : 'Bestellungen geschlossen');
    ctx.melden(auf ? 'Bestellungen sind jetzt offen.' : 'Bestellungen sind jetzt geschlossen.');
    return ctx.weiter('/einstellungen');
  }],
  ['GET', '/nachrichten', 'admin', async ctx => {
    const z = await q('select * from mail order by gesendet_am is not null, id desc limit 100');
    return ctx.seite('Nachrichten', html`${!mailAktiv() && html`<p class="meldung fehler">Der E-Mail-Versand ist noch nicht eingerichtet. Nachrichten sammeln sich hier, bis auf dem Server MAIL_API_KEY und MAIL_ABSENDER stehen.</p>`}${z.length ? html`<div class="mails">${z.map(m => html`<details class="karte"><summary><b>${m.betreff}</b> an ${m.an} · ${m.gesendet_am ? 'gesendet ' + zeit(m.gesendet_am) : 'nicht gesendet'}</summary>${m.fehler && html`<p class="meldung fehler">${m.fehler}</p>`}<pre>${m.inhalt}</pre>${!m.gesendet_am && mailAktiv() && html`<form method="post" action="/nachrichten/${m.id}"><button class="knopf zweit">Noch einmal senden</button></form>`}</details>`)}</div>` : leer('Noch keine Nachrichten.')}`);
  }],
  ['POST', '/nachrichten/:id', 'admin', async (ctx, id) => {
    await senden([id]);
    const [m] = await q('select gesendet_am, fehler from mail where id = $1', [id]);
    ctx.melden(m?.gesendet_am ? 'Die Nachricht ist gesendet.' : 'Das Senden hat nicht geklappt. ' + (m?.fehler || ''), m?.gesendet_am ? 'ok' : 'fehler');
    return ctx.weiter('/nachrichten');
  }],
];
