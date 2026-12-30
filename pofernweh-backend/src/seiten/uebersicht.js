import { q } from '../db.js';
import { html, euro, heute, monatPlus, monatName, monatKurz, zeit } from '../html.js';
import { leer, status, tabelle } from '../layout.js';
import { UNBEZAHLT, FRIST } from '../bestellung.js';
import { fehltFuerAktiv } from './partner.js';

const kachel = (name, wert, zusatz) => html`<div class="kachel"><span>${name}</span><b>${wert}</b><small>${zusatz}</small></div>`;

function diagramm(monate) {
  const max = Math.max(...monate.map(m => m.netto), 1), potenz = 10 ** Math.floor(Math.log10(max));
  const oben = [1, 2, 5, 10].map(f => f * potenz).find(w => w >= max), h = 200, b = 60;
  const y = w => 14 + h - (w / oben) * h;
  return html`<svg class="diagramm" viewBox="0 0 ${70 + b * 12} ${h + 44}" role="img" aria-label="Netto-Umsatz der letzten zwölf Monate, Zahlen in der Tabelle darunter">
${[0, 0.5, 1].map(t => html`<line x1="66" x2="${66 + b * 12}" y1="${y(oben * t)}" y2="${y(oben * t)}" class="${t ? 'gitter' : 'achse'}"/><text x="58" y="${y(oben * t) + 4}" class="r">${(oben * t / 100).toLocaleString('de-DE')} €</text>`)}
${monate.map((m, i) => {
    const x = 66 + b * i, k = m.netto > 0 ? Math.max(2, (m.netto / oben) * h) : 0, r = Math.min(4, k), u = 14 + h;
    return html`<g class="saeule" data-tipp="${monatName(m.monat)}: ${euro(m.netto)} Umsatz, ${m.anzahl} ${m.anzahl === 1 ? 'Verkauf' : 'Verkäufe'}"><rect x="${x}" y="14" width="${b}" height="${h}" class="flaeche"/>${k > 0 && html`<path d="M${x + 18} ${u}V${u - k + r}q0 ${-r} ${r} ${-r}h${24 - 2 * r}q${r} 0 ${r} ${r}V${u}z"/>`}<text x="${x + 30}" y="${u + 20}">${monatKurz(m.monat)}</text></g>`;
  })}</svg>`;
}

export default [['GET', '/', 'nutzer', async ctx => {
  const p = ctx.partnerId, jetzt = heute().slice(0, 7), start = monatPlus(jetzt, -11);
  const [reihe, [zahlen], offen, letzte, [firma]] = await Promise.all([
    q(`select to_char(bezahlt_am at time zone 'Europe/Berlin', 'YYYY-MM') monat, sum(netto_cent)::bigint netto, sum(provision_cent)::bigint provision, count(*) filter (where netto_cent > 0) anzahl
       from bestellwert where ($1::bigint is null or partner_id = $1) and bezahlt_am >= $2::timestamp at time zone 'Europe/Berlin' group by 1`, [p, start + '-01']),
    q(`select count(*) filter (where status = 'eingegangen') neu, count(*) filter (where bezahlt_am is not null and versandt_am is null and storniert_am is null and erstattet_am is null) versand,
       count(*) filter (where status = 'eingegangen' and eingang_am < now() - interval '1 day') alt, count(*) filter (where ${UNBEZAHLT}) unbezahlt, count(*) filter (where ${FRIST}) frist,
       (select count(*) from widerruf w left join bestellung x on x.id = w.bestellung_id where w.erledigt_am is null and ($1::bigint is null or x.partner_id = $1)) widerrufe from bestellung where ($1::bigint is null or partner_id = $1)`, [p]),
    q(`select coalesce(sum(summe_cent) filter (where summe_cent > 0), 0)::bigint summe, count(*) filter (where summe_cent > 0) n, count(*) filter (where summe_cent > 0 and faellig < (now() at time zone 'Europe/Berlin')::date) faellig from rechnung where art = 'rechnung' and not storniert and bezahlt_am is null and ($1::bigint is null or partner_id = $1)`, [p]),
    q(`select b.id, b.nummer, b.produkt_name, b.menge, b.waren_cent + b.versand_cent summe, b.status, b.eingang_am, p.firma from bestellung b join partner p on p.id = b.partner_id where ($1::bigint is null or b.partner_id = $1) order by b.id desc limit 6`, [p]),
    ctx.admin ? [] : q('select * from partner where id = $1', [p]),
  ]);
  const monate = Array.from({ length: 12 }, (_, i) => { const monat = monatPlus(start, i); return { netto: 0, provision: 0, anzahl: 0, ...reihe.find(r => r.monat === monat), monat }; });
  const dieser = monate[11], vor = monate[10];
  const aufgaben = [];
  if (zahlen.neu) aufgaben.push(html`<a href="/bestellungen?status=eingegangen">${zahlen.neu} ${zahlen.neu === 1 ? 'neue Bestellung wartet' : 'neue Bestellungen warten'} auf ${ctx.admin ? 'einen Partner' : 'dich'}</a>${zahlen.alt ? html` <b>(${zahlen.alt} länger als einen Tag)</b>` : ''}`);
  if (zahlen.versand) aufgaben.push(html`<a href="/bestellungen?status=bezahlt">${zahlen.versand} bezahlte ${zahlen.versand === 1 ? 'Bestellung ist' : 'Bestellungen sind'} noch nicht versandt</a>`);
  if (zahlen.unbezahlt) aufgaben.push(html`<a href="/bestellungen?status=unbezahlt">${zahlen.unbezahlt} ${zahlen.unbezahlt === 1 ? 'Bestellung ist' : 'Bestellungen sind'} seit über sieben Tagen angenommen, aber nicht als bezahlt gemeldet</a>`);
  if (zahlen.widerrufe) aufgaben.unshift(html`<a href="/widerrufe">${zahlen.widerrufe} ${zahlen.widerrufe === 1 ? 'Widerruf ist' : 'Widerrufe sind'} noch nicht erledigt</a>`);
  if (ctx.admin && zahlen.frist) aufgaben.push(html`<a href="/bestellungen?status=frist">${zahlen.frist} ${zahlen.frist === 1 ? 'Bestellung hat' : 'Bestellungen haben'} die Löschfrist erreicht. Bitte Kundendaten löschen</a>`);
  if (offen[0].faellig) aufgaben.push(html`<a href="/rechnungen">${offen[0].faellig} ${offen[0].faellig === 1 ? 'Rechnung ist' : 'Rechnungen sind'} überfällig</a>`);
  let partner = [];
  if (ctx.admin) {
    const [[pr], [ma], [e]] = await Promise.all([q('select count(*) n from produkt where freigegeben_am is null and sichtbar'), q('select count(*) n from mail where gesendet_am is null'), q('select firma, bestellungen_offen from einstellung')]);
    if (pr.n) aufgaben.push(html`<a href="/produkte">${pr.n} ${pr.n === 1 ? 'Produkt wartet' : 'Produkte warten'} auf deine Freigabe</a>`);
    if (ma.n) aufgaben.push(html`<a href="/nachrichten">${ma.n} ${ma.n === 1 ? 'Nachricht wurde' : 'Nachrichten wurden'} nicht verschickt</a>`);
    if (!e.firma) aufgaben.push(html`<a href="/einstellungen">Firmendaten für Rechnungen eintragen</a>`);
    if (!e.bestellungen_offen) aufgaben.push(html`Bestellungen sind geschlossen. <a href="/einstellungen">In den Einstellungen öffnen</a>, sobald alles bereit ist.`);
    partner = await q(`select p.id, p.firma, coalesce(sum(b.netto_cent), 0)::bigint netto, coalesce(sum(b.provision_cent), 0)::bigint provision, count(b.id) filter (where b.netto_cent > 0) anzahl
      from partner p left join bestellwert b on b.partner_id = p.id and b.bezahlt_am >= $1::timestamp at time zone 'Europe/Berlin' group by p.id order by netto desc, p.firma limit 20`, [start + '-01']);
  } else {
    const fehlt = fehltFuerAktiv(firma);
    if (fehlt.length) aufgaben.push(html`<a href="/unternehmen">Unternehmensdaten ergänzen</a>: ${fehlt.join(', ')}`);
    if (firma.status === 'gesperrt') aufgaben.unshift(html`<b>Dein Angebot ist gerade gesperrt.</b> ${firma.sperrgrund}`);
  }
  return ctx.seite('Übersicht', html`
<div class="kacheln">
${kachel('Netto-Umsatz im ' + monatName(jetzt), euro(dieser.netto), `${monatName(vor.monat)}: ${euro(vor.netto)}`)}
${kachel(ctx.admin ? 'Unsere Provision' : 'Provision an PoFernweh', euro(dieser.provision), `${monatName(vor.monat)}: ${euro(vor.provision)}`)}
${kachel('Verkäufe', dieser.anzahl, `${monatName(vor.monat)}: ${vor.anzahl}`)}
${kachel('Offene Rechnungen', euro(offen[0].summe), offen[0].n ? `${offen[0].n} offen` : 'alles bezahlt')}</div>
<p class="klein">Umsatz zählt ab Zahlungseingang, ohne Umsatzsteuer und ohne Versand. Widerrufe und Erstattungen sind abgezogen.</p>
<section class="karte"><h2>Zu erledigen</h2>${aufgaben.length ? html`<ul class="aufgaben">${aufgaben.map(a => html`<li>${a}</li>`)}</ul>` : leer('Gerade ist nichts offen.')}</section>
<section class="karte"><h2>Netto-Umsatz der letzten zwölf Monate</h2><div class="bild">${diagramm(monate)}</div><details><summary>Als Tabelle</summary>${tabelle([['Monat', m => monatName(m.monat)], ['Verkäufe', m => m.anzahl, 'r'], ['Netto-Umsatz', m => euro(m.netto), 'r'], ['Provision', m => euro(m.provision), 'r']], [...monate].reverse())}</details></section>
${ctx.admin && html`<section class="karte"><h2>Partner, letzte zwölf Monate</h2>${partner.length ? tabelle([['Partner', z => html`<a href="/partner/${z.id}">${z.firma}</a>`], ['Verkäufe', z => z.anzahl, 'r'], ['Netto-Umsatz', z => euro(z.netto), 'r'], ['Provision', z => euro(z.provision), 'r']], partner) : leer(html`Noch kein Partner. <a href="/partner/neu">Ersten Partner anlegen</a>`)}</section>`}
<section class="karte"><h2>Letzte Bestellungen</h2>${letzte.length ? tabelle([['Nummer', z => html`<a href="/bestellungen/${z.id}">${z.nummer}</a>`], ['Eingang', z => zeit(z.eingang_am)], ...(ctx.admin ? [['Partner', z => z.firma]] : []), ['Produkt', z => `${z.menge} × ${z.produkt_name}`], ['Summe', z => euro(z.summe), 'r'], ['Status', z => status(z.status)]], letzte) : leer('Noch keine Bestellung.')}</section>`);
}]];
