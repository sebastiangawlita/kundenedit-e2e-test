import { q } from '../db.js';
import { html, euro, tag, monatName, Eingabefehler, NichtGefunden } from '../html.js';
import { feld, leer, tabelle, wahl } from '../layout.js';
import { offenePositionen, stellen, stornieren, fehltFuerRechnung, letzterMonat } from '../abrechnung.js';
import { vormerken, senden } from '../mail.js';
import { protokoll } from './verwaltung.js';

const zustand = r => r.art === 'storno' ? 'Storno' : r.storniert ? 'storniert' : r.bezahlt_am ? 'bezahlt am ' + tag(r.bezahlt_am) : r.summe_cent <= 0 ? 'Gutschrift offen' : r.ueberfaellig ? 'überfällig' : 'offen';
const adresse = e => html`${e.firma}<br>${e.strasse}<br>${e.plz} ${e.ort}<br>${e.land}<br>USt-IdNr. ${e.ust_id}`;

export default [
  ['GET', '/rechnungen', 'nutzer', async ctx => {
    const partner = ctx.admin ? Number(ctx.url.searchParams.get('partner')) || null : ctx.partnerId, wunsch = ctx.url.searchParams.get('monat') || '';
    const monat = /^20\d\d-(0[1-9]|1[0-2])$/.test(wunsch) && wunsch <= letzterMonat() ? wunsch : letzterMonat();
    const z = await q(`select r.*, p.firma, r.faellig < (now() at time zone 'Europe/Berlin')::date ueberfaellig from rechnung r join partner p on p.id = r.partner_id where ($1::bigint is null or r.partner_id = $1) order by r.id desc limit 300`, [partner]);
    let lauf = '';
    if (ctx.admin) {
      const [e] = await q('select * from einstellung'), alle = await q('select * from partner where ($1::bigint is null or id = $1) order by firma', [partner]);
      const erledigt = new Set((await q("select partner_id from rechnung where monat = $1 and art = 'rechnung' and not storniert", [monat + '-01'])).map(r => r.partner_id));
      const offen = [];
      for (const p of alle) if (!erledigt.has(p.id)) { const pos = await offenePositionen(q, p.id, monat); if (pos.length) offen.push({ p, n: pos.length, summe: pos.reduce((s, x) => s + x.betrag_cent, 0), fehlt: fehltFuerRechnung(e, p) }); }
      lauf = html`<section class="karte"><h2>Abrechnung für ${monatName(monat)}</h2><form method="get" class="filter">${feld('monat', 'Monat', monat, { art: 'month' })}${alle.length > 1 || partner ? wahl('partner', 'Partner', [['', 'Alle'], ...(partner ? [[partner, alle[0]?.firma]] : alle.map(p => [p.id, p.firma]))], partner || '') : ''}<button class="knopf zweit">Anzeigen</button></form>
${offen.length ? tabelle([['Partner', o => html`<a href="/partner/${o.p.id}">${o.p.firma}</a>`], ['Bestellungen', o => o.n, 'r'], ['Provision', o => euro(o.summe), 'r'], ['', o => o.fehlt.length ? html`Es fehlt: ${o.fehlt.join(', ')}` : html`<form method="post" action="/rechnungen/stellen" data-frage="Rechnung für ${monatName(monat)} an ${o.p.firma} erstellen?"><input type="hidden" name="partner" value="${o.p.id}"><input type="hidden" name="monat" value="${monat}"><button class="knopf klein-knopf">Rechnung erstellen</button></form>`]], offen) : leer('Für diesen Monat ist nichts mehr abzurechnen.')}</section>`;
    }
    return ctx.seite('Rechnungen', html`${lauf}<section class="karte"><h2>${ctx.admin ? 'Erstellte Rechnungen' : 'Rechnungen von PoFernweh'}</h2>${z.length ? tabelle([['Nummer', r => html`<a href="/rechnungen/${r.id}">${r.nummer}</a>`], ...(ctx.admin ? [['Partner', r => r.firma]] : []), ['Monat', r => monatName(r.monat)], ['Datum', r => tag(r.datum)], ['Fällig', r => r.art === 'storno' ? '–' : tag(r.faellig)], ['Betrag', r => euro(r.summe_cent), 'r'], ['Status', r => zustand(r)]], z) : leer('Noch keine Rechnung.')}</section>`);
  }],
  ['POST', '/rechnungen/stellen', 'admin', async ctx => {
    const partnerId = Number(ctx.f('partner')) || 0, monat = ctx.f('monat'), r = await stellen(partnerId, monat);
    await protokoll(ctx, `Rechnung ${r.nummer} erstellt`, q, partnerId);
    const [p] = await q('select intern_email, kunden_email from partner where id = $1', [partnerId]);
    await senden([await vormerken(q, p.intern_email || p.kunden_email, `Rechnung ${r.nummer} für ${monatName(monat)}`, `Hallo,\n\ndie Provisionsrechnung ${r.nummer} für ${monatName(monat)} liegt in deinem Partnerbereich:\n${ctx.basis}/rechnungen/${r.id}\n\nPoFernweh`)]);
    ctx.melden(`Rechnung ${r.nummer} ist erstellt.`);
    return ctx.weiter('/rechnungen/' + r.id);
  }],
  ['GET', '/rechnungen/:id', 'nutzer', async (ctx, id) => {
    const [r] = await q(`select r.*, r.faellig < (now() at time zone 'Europe/Berlin')::date ueberfaellig, b.nummer bezug, s.id storno_id, s.nummer storno_nummer from rechnung r left join rechnung b on b.id = r.bezug_id left join rechnung s on s.bezug_id = r.id where r.id = $1 and ($2::bigint is null or r.partner_id = $2)`, [id, ctx.partnerId]);
    if (!r) throw new NichtGefunden();
    const pos = await q('select * from rechnungsposition where rechnung_id = $1 order by id', [id]), a = r.absender, titel = r.art === 'storno' ? 'Stornorechnung' : r.summe_cent < 0 ? 'Gutschrift' : 'Rechnung';
    return ctx.seite(`${titel} ${r.nummer}`, html`<div class="nicht-drucken"><p>Status: <b>${zustand(r)}</b>${r.storno_id && html` · <a href="/rechnungen/${r.storno_id}">Storno ${r.storno_nummer}</a>`}</p><div class="schritte"><button class="knopf" data-drucken>Drucken oder als PDF sichern</button>
${ctx.admin && r.art === 'rechnung' && !r.storniert && html`<form method="post" action="/rechnungen/${id}/zahlung"><input type="hidden" name="bezahlt" value="${r.bezahlt_am ? '' : '1'}"><button class="knopf zweit">${r.bezahlt_am ? 'Zahlung zurücknehmen' : 'Als bezahlt markieren'}</button></form>${!r.bezahlt_am && html`<form method="post" action="/rechnungen/${id}/storno" data-frage="Rechnung ${r.nummer} stornieren? Der Monat lässt sich danach neu abrechnen."><button class="knopf zweit">Stornieren</button></form>`}`}</div></div>
<article class="karte blatt"><p class="absender">${a.firma} · ${a.anschrift}</p><div class="zwei"><address>${adresse(r.empfaenger)}</address><dl><dt>Nummer</dt><dd>${r.nummer}</dd><dt>Datum</dt><dd>${tag(r.datum)}</dd><dt>Leistungszeitraum</dt><dd>${monatName(r.monat)}</dd>${r.art === 'rechnung' && r.summe_cent > 0 && html`<dt>Zahlbar bis</dt><dd>${tag(r.faellig)}</dd>`}</dl></div>
<h2>${titel}${r.bezug && ` zu ${r.bezug}`}</h2><p>Vermittlungsprovision nach Anlage 1 des Händlervertrags</p>${tabelle([['Bestellung', p => p.text], ['Netto-Warenwert', p => euro(p.netto_cent), 'r'], ['Provision', p => euro(p.betrag_cent), 'r']], pos)}
<p class="summe">Gesamt netto <b>${euro(r.summe_cent)}</b></p><p>Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge). Diese Rechnung enthält keine Umsatzsteuer.</p>${r.art === 'rechnung' && r.summe_cent > 0 && html`<p>Bitte überweise den Betrag bis ${tag(r.faellig)} unter Angabe der Nummer ${r.nummer} auf: ${a.bank}</p>`}
<p class="fuss">${a.firma} · ${a.anschrift}${a.register && ` · ${a.register}`} · Vertreten durch ${a.vertreter} · ${a.email} · Steuernummer ${a.steuernummer}</p></article>`);
  }],
  ['POST', '/rechnungen/:id/zahlung', 'admin', async (ctx, id) => {
    const [r] = await q("update rechnung set bezahlt_am = case when $2 then coalesce(bezahlt_am, now()) end where id = $1 and art = 'rechnung' and not storniert returning nummer, partner_id, bezahlt_am", [id, ctx.f('bezahlt') === '1']);
    if (!r) throw new Eingabefehler('Diese Rechnung lässt sich nicht als bezahlt markieren.');
    await protokoll(ctx, `Rechnung ${r.nummer}: ${r.bezahlt_am ? 'bezahlt' : 'Zahlung zurückgenommen'}`, q, r.partner_id);
    ctx.melden(r.bezahlt_am ? 'Als bezahlt markiert.' : 'Die Zahlung ist zurückgenommen.');
    return ctx.weiter('/rechnungen/' + id);
  }],
  ['POST', '/rechnungen/:id/storno', 'admin', async (ctx, id) => {
    const r = await stornieren(id);
    await protokoll(ctx, `Stornorechnung ${r.nummer} erstellt`);
    ctx.melden(`Stornorechnung ${r.nummer} ist erstellt.`);
    return ctx.weiter('/rechnungen/' + r.id);
  }],
];
