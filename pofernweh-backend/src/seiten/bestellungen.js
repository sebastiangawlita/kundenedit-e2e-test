import { q, tx } from '../db.js';
import { html, euro, prozent, zeit, cent, heute, NichtGefunden, Eingabefehler } from '../html.js';
import { leer, status, tabelle, wahl, feld, blaettern, seitenzahl, PRO_SEITE } from '../layout.js';
import { STATUS, UNBEZAHLT, FRIST, langeUnbezahlt, moegliche, aktion, zuruecknehmen } from '../bestellung.js';
import { LAENDER } from '../abrechnung.js';
import { protokoll } from './verwaltung.js';

function filter(ctx) {
  const g = n => ctx.url.searchParams.get(n)?.trim().slice(0, 100) || '', bedingung = ['($1::bigint is null or b.partner_id = $1)'], werte = [ctx.partnerId];
  const dazu = (sql, w) => { werte.push(w); bedingung.push(sql.replaceAll('?', '$' + werte.length)); };
  const f = { status: ['unbezahlt', 'frist'].includes(g('status')) || Object.hasOwn(STATUS, g('status')) ? g('status') : '', monat: /^20\d\d-(0[1-9]|1[0-2])$/.test(g('monat')) ? g('monat') : '', suche: g('suche') };
  if (f.status === 'unbezahlt') bedingung.push(UNBEZAHLT);
  else if (f.status === 'frist') bedingung.push(FRIST);
  else if (f.status) dazu('b.status = ?', f.status);
  if (f.monat) dazu("(b.eingang_am >= (?||'-01')::timestamp at time zone 'Europe/Berlin' and b.eingang_am < ((?||'-01')::date + interval '1 month')::timestamp at time zone 'Europe/Berlin')", f.monat);
  if (f.suche) dazu('(position(lower(?) in lower(concat_ws(chr(10), b.nummer, b.kunde_name, b.kunde_email, b.produkt_name))) > 0)', f.suche);
  return { f, wo: bedingung.join(' and '), werte };
}
// Zellen, die mit = + - @ beginnen, würde Excel als Formel ausführen.
export const csv = zeilen => '\ufeff' + zeilen.map(z => z.map(w => { let t = String(w ?? ''); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(,\d+)?$/.test(t)) t = "'" + t; return '"' + t.replaceAll('"', '""') + '"'; }).join(';')).join('\r\n');
export const csvAntwort = (name, zeilen) => ({ datei: csv(zeilen), kopf: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-${heute()}.csv"` } });
const zahl = c => (c / 100).toFixed(2).replace('.', ',');
const sucheForm = (inhalt) => html`<form class="filter" method="get">${inhalt}<button class="knopf zweit">Filtern</button></form>`;

export default [
  ['GET', '/bestellungen', 'nutzer', async ctx => {
    const { f, wo, werte } = filter(ctx), s = seitenzahl(ctx);
    const z = await q(`select b.*, p.firma from bestellwert b join partner p on p.id = b.partner_id where ${wo} order by b.id desc limit ${PRO_SEITE + 1} offset ${(s - 1) * PRO_SEITE}`, werte);
    const export_ = new URLSearchParams(Object.entries(f).filter(([, w]) => w));
    return ctx.seite('Bestellungen', html`${sucheForm(html`${feld('suche', 'Suche', f.suche)}${wahl('status', 'Status', [['', 'Alle'], ...Object.entries(STATUS), ['unbezahlt', 'Seit 7 Tagen unbezahlt'], ['frist', 'Löschfrist abgelaufen']], f.status)}${feld('monat', 'Eingang im Monat', f.monat, { art: 'month' })}`)}
${z.length ? tabelle([['Nummer', b => html`<a href="/bestellungen/${b.id}">${b.nummer}</a>`], ['Eingang', b => zeit(b.eingang_am)], ...(ctx.admin ? [['Partner', b => html`<a href="/partner/${b.partner_id}">${b.firma}</a>`]] : []), ['Kunde', b => b.kunde_name || 'gelöscht'], ['Produkt', b => `${b.menge} × ${b.produkt_name}`], ['Summe', b => euro(b.waren_cent + b.versand_cent), 'r'], ['Provision', b => b.bezahlt_am ? euro(b.provision_cent) : '–', 'r'], ['Status', b => html`${status(b.status)}${langeUnbezahlt(b) && html` <span class="status s-eingegangen">Unbezahlt</span>`}`]], z.slice(0, PRO_SEITE)) : leer('Keine Bestellung passt zu dieser Auswahl.')}
${blaettern(ctx, z.length > PRO_SEITE)}<p><a href="/bestellungen.csv?${export_}">Diese Auswahl als CSV für Excel laden</a> · <a href="/widerrufe">Alle Widerrufe</a></p>`);
  }],
  ['GET', '/bestellungen.csv', 'nutzer', async ctx => {
    const { wo, werte } = filter(ctx), z = await q(`select b.*, p.firma from bestellwert b join partner p on p.id = b.partner_id where ${wo} order by b.id desc limit 20000`, werte);
    await protokoll(ctx, `Bestellungen exportiert (${z.length})`);
    return csvAntwort('bestellungen', [['Nummer', 'Eingang', 'Partner', 'Status', 'Produkt', 'Menge', 'Warenwert brutto', 'Versand', 'Erstattet', 'Netto-Umsatz', 'Provision', 'Bezahlt am', 'Versandt am', 'Name', 'E-Mail', 'Telefon', 'Straße', 'PLZ', 'Ort', 'Land'],
      ...z.map(b => [b.nummer, zeit(b.eingang_am), b.firma, STATUS[b.status], b.produkt_name, b.menge, zahl(b.waren_cent), zahl(b.versand_cent), zahl(b.erstattet_cent), zahl(b.netto_cent), zahl(b.provision_cent), zeit(b.bezahlt_am), zeit(b.versandt_am), b.kunde_name, b.kunde_email, b.kunde_telefon, b.kunde_strasse, b.kunde_plz, b.kunde_ort, b.kunde_land])]);
  }],
  ['GET', '/bestellungen/:id', 'nutzer', async (ctx, id) => {
    const [b] = await q('select b.*, p.firma from bestellwert b join partner p on p.id = b.partner_id where b.id = $1 and ($2::bigint is null or b.partner_id = $2)', [id, ctx.partnerId]);
    if (!b) throw new NichtGefunden();
    const verlauf = await q('select e.*, n.name from ereignis e left join nutzer n on n.id = e.nutzer_id where bestellung_id = $1 order by e.id desc', [id]);
    const widerrufe = await q('select * from widerruf where bestellung_id = $1 order by id desc', [id]);
    const schritte = moegliche(b);
    const knopf = ([name, a]) => html`<form method="post" action="/bestellungen/${id}" class="schritt" ${a.frage ? html`data-frage="${a.frage}"` : ''}><input type="hidden" name="aktion" value="${name}">
${name === 'versandt' && feld('sendungsnummer', 'Sendungsnummer (wenn vorhanden)', '', { max: 100 })}${name === 'erstattung' && feld('betrag', 'Betrag der Erstattung (Warenwert, brutto)', '', { zahl: 'decimal', pflicht: true, hilfe: `Höchstens ${euro(b.waren_cent - b.erstattet_cent)}` })}<button class="knopf ${a.leise ? 'zweit' : ''}">${a.knopf}</button></form>`;
    return ctx.seite('Bestellung ' + b.nummer, html`<p>${status(b.status)} Eingang ${zeit(b.eingang_am)}${ctx.admin && html` · Partner <a href="/partner/${b.partner_id}">${b.firma}</a>`}</p>
${langeUnbezahlt(b) && html`<p class="meldung fehler">${ctx.admin ? 'Seit über sieben Tagen ist keine Zahlung gemeldet. Frag beim Partner nach: Ohne diese Meldung entsteht keine Provision.' : 'Seit über sieben Tagen ist keine Zahlung eingetragen. Ist das Geld da, klicke auf „Zahlung erhalten“. Sonst erinnere den Kunden oder storniere die Bestellung, solange sie nicht versandt ist.'}</p>`}
${widerrufe.map(w => html`<p class="meldung ${w.erledigt_am ? 'ok' : 'fehler'}">Der Kunde hat am ${zeit(w.eingang_am)} widerrufen (${w.umfang || 'ganze Bestellung'}). ${w.erledigt_am ? 'Erledigt.' : html`${b.versandt_am ? 'Trag den Widerruf unten ein.' : 'Storniere die Bestellung oder lehne sie ab, sie ist noch nicht versandt.'} Danach unter <a href="/widerrufe">Widerrufe</a> als erledigt markieren.`}</p>`)}
<div class="zwei"><section class="karte"><h2>Kunde</h2>${b.anonym_am ? leer('Die Kundendaten wurden am ' + zeit(b.anonym_am) + ' gelöscht.') : html`<address>${b.kunde_name}<br>${b.kunde_strasse}<br>${b.kunde_plz} ${b.kunde_ort}<br>${LAENDER[b.kunde_land] || b.kunde_land}</address><p><a href="mailto:${b.kunde_email}">${b.kunde_email}</a>${b.kunde_telefon && html`<br>${b.kunde_telefon}`}</p>${b.kunde_notiz && html`<p><b>Nachricht:</b> ${b.kunde_notiz}</p>`}<p><a href="/kunden/${b.kunde_schluessel}">Alle Bestellungen dieses Kunden</a></p>`}</section>
<section class="karte"><h2>Beträge</h2><dl><dt>${b.menge} × ${b.produkt_name}</dt><dd>${euro(b.waren_cent)}</dd><dt>Versand</dt><dd>${euro(b.versand_cent)}</dd><dt><b>Kunde zahlt</b></dt><dd><b>${euro(b.waren_cent + b.versand_cent)}</b></dd>
${b.erstattet_cent > 0 && html`<dt>Erstattet</dt><dd>−${euro(b.erstattet_cent)}</dd>`}<dt>Netto-Umsatz</dt><dd>${b.bezahlt_am ? euro(b.netto_cent) : 'ab Zahlung'}</dd><dt>Provision${b.provision_bp !== null && ` (${prozent(b.provision_bp)}, mindestens ${euro(b.mindest_cent)})`}</dt><dd>${b.bezahlt_am ? euro(b.provision_cent) : 'ab Zahlung'}</dd></dl>${b.sendungsnummer && html`<p>Sendungsnummer: ${b.sendungsnummer}</p>`}</section></div>
<section class="karte"><h2>Nächster Schritt</h2>${b.status === 'eingegangen' && !ctx.admin && html`<p>Mit der Annahme kommt der Kaufvertrag mit dir zustande. Bestätigung und Zahlungsaufforderung schickst du dem Kunden selbst.</p>`}${schritte.length ? html`<div class="schritte">${schritte.map(knopf)}</div>` : leer('Diese Bestellung ist abgeschlossen.')}</section>
<section class="karte"><h2>Verlauf</h2><ol class="verlauf">${verlauf.map(e => html`<li class="${e.zurueckgenommen ? 'weg' : ''}"><time>${zeit(e.am)}</time> ${e.text} <small>${e.name || ''}</small></li>`)}<li><time>${zeit(b.eingang_am)}</time> Bestellung eingegangen</li></ol>
${ctx.admin && html`<div class="schritte">${verlauf.some(e => e.vorher && !e.zurueckgenommen) && html`<form method="post" action="/bestellungen/${id}/zurueck" data-frage="Den letzten Schritt zurücknehmen?"><button class="knopf zweit">Letzten Schritt zurücknehmen</button></form>`}
${!b.anonym_am && !['eingegangen', 'angenommen', 'bezahlt'].includes(b.status) && html`<form method="post" action="/bestellungen/${id}/anonym" data-frage="Name, Anschrift und Kontakt dieser Bestellung endgültig löschen? Beträge bleiben für die Abrechnung erhalten."><button class="knopf zweit">Kundendaten löschen</button></form>`}</div>`}</section>`);
  }],
  ['POST', '/bestellungen/:id', 'nutzer', async (ctx, id) => {
    const name = ctx.f('aktion');
    const text = await aktion(id, name, { partnerId: ctx.partnerId, nutzerId: ctx.nutzer.id, sendungsnummer: ctx.f('sendungsnummer'), erstattungCent: name === 'erstattung' ? cent(ctx.f('betrag'), 'Betrag') : 0 });
    ctx.melden('Gespeichert: ' + text);
    return ctx.weiter('/bestellungen/' + id);
  }],
  ['POST', '/bestellungen/:id/zurueck', 'admin', async (ctx, id) => { await zuruecknehmen(id, ctx.nutzer.id); ctx.melden('Der letzte Schritt ist zurückgenommen.'); return ctx.weiter('/bestellungen/' + id); }],
  ['POST', '/bestellungen/:id/anonym', 'admin', async (ctx, id) => {
    await tx(async t => {
      const [b] = await t(`update bestellung set kunde_schluessel = null, kunde_name = null, kunde_email = null, kunde_telefon = null, kunde_strasse = null, kunde_plz = null, kunde_ort = null, kunde_notiz = null, sendungsnummer = '', anonym_am = now()
        where id = $1 and anonym_am is null and status not in ('eingegangen','angenommen','bezahlt') returning nummer`, [id]);
      if (!b) throw new Eingabefehler('Kundendaten lassen sich erst löschen, wenn die Bestellung abgeschlossen oder versandt ist.');
      await t('delete from mail where bestellung_id = $1', [id]);
      await t('delete from widerruf where bestellung_id = $1', [id]);
      // Frühere Zwischenstände und der Verlaufstext können eine Sendungsnummer enthalten.
      await t(`update ereignis set vorher = case when vorher is null then null else vorher || '{"sendungsnummer":""}' end, text = split_part(text, ', Sendungsnummer', 1) where bestellung_id = $1`, [id]);
      await protokoll(ctx, 'Kundendaten gelöscht: ' + b.nummer, t);
    });
    ctx.melden('Die Kundendaten sind gelöscht.');
    return ctx.weiter('/bestellungen/' + id);
  }],
  ['GET', '/kunden', 'nutzer', async ctx => {
    const suche = ctx.url.searchParams.get('suche')?.trim().slice(0, 100) || '', s = seitenzahl(ctx);
    const z = await q(`select kunde_schluessel, (array_agg(kunde_name order by id desc))[1] name, (array_agg(kunde_email order by id desc))[1] email, (array_agg(kunde_plz || ' ' || kunde_ort order by id desc))[1] ort,
      count(*) anzahl, sum(netto_cent)::bigint netto, max(eingang_am) zuletzt from bestellwert where ($1::bigint is null or partner_id = $1) and kunde_schluessel is not null
      group by 1 having $2 = '' or bool_or(position(lower($2) in lower(concat_ws(chr(10), kunde_name, kunde_email, kunde_ort))) > 0) order by zuletzt desc limit ${PRO_SEITE + 1} offset ${(s - 1) * PRO_SEITE}`, [ctx.partnerId, suche]);
    return ctx.seite('Kunden', html`${sucheForm(feld('suche', 'Name, E-Mail oder Ort', suche))}${z.length ? tabelle([['Name', k => html`<a href="/kunden/${k.kunde_schluessel}">${k.name}</a>`], ['E-Mail', k => k.email], ['Ort', k => k.ort], ['Bestellungen', k => k.anzahl, 'r'], ['Netto-Umsatz', k => euro(k.netto), 'r'], ['Zuletzt', k => zeit(k.zuletzt)]], z.slice(0, PRO_SEITE)) : leer(suche ? 'Kein Kunde passt zu dieser Suche.' : 'Noch keine Kunden. Sie erscheinen hier mit der ersten Bestellung.')}${blaettern(ctx, z.length > PRO_SEITE)}
<p class="klein">Kundendaten sind nur für die Abwicklung der Bestellung da. Für Werbung brauchst du eine eigene Einwilligung des Kunden.</p>`);
  }],
  ['GET', '/kunden/:wort', 'nutzer', async (ctx, k) => {
    const z = await q('select b.*, p.firma from bestellwert b join partner p on p.id = b.partner_id where kunde_schluessel = $1 and ($2::bigint is null or partner_id = $2) order by b.id desc limit 200', [String(k), ctx.partnerId]);
    if (!z.length) throw new NichtGefunden();
    const n = z[0];
    return ctx.seite(n.kunde_name, html`<section class="karte"><address>${n.kunde_strasse}<br>${n.kunde_plz} ${n.kunde_ort}<br>${LAENDER[n.kunde_land] || n.kunde_land}</address><p><a href="mailto:${n.kunde_email}">${n.kunde_email}</a>${n.kunde_telefon && html`<br>${n.kunde_telefon}`}</p></section>
<section class="karte"><h2>Bestellungen</h2>${tabelle([['Nummer', b => html`<a href="/bestellungen/${b.id}">${b.nummer}</a>`], ['Eingang', b => zeit(b.eingang_am)], ...(ctx.admin ? [['Partner', b => b.firma]] : []), ['Produkt', b => `${b.menge} × ${b.produkt_name}`], ['Netto-Umsatz', b => euro(b.netto_cent), 'r'], ['Status', b => status(b.status)]], z)}</section>`);
  }],
];
