// Füllt eine LEERE Datenbank mit erfundenen Daten zum Ausprobieren. Bricht ab, sobald echte Daten da sind.
import { pool, q } from '../src/db.js';
import { passwortHash, stempel } from '../src/sicherheit.js';
import { aktion } from '../src/bestellung.js';
import { stellen } from '../src/abrechnung.js';
import { heute, monatPlus } from '../src/html.js';

if ((await q('select 1 from nutzer union all select 1 from partner limit 1')).length) { console.error('Abbruch: Die Datenbank ist nicht leer.'); process.exit(1); }
const passwort = process.env.DEMO_PASSWORT;
if (!passwort || passwort.length < 12) { console.error('Bitte DEMO_PASSWORT mit mindestens 12 Zeichen setzen.'); process.exit(1); }
const hash = await passwortHash(passwort);
await q(`update einstellung set firma = 'Muster Plattform LLC (Demo)', anschrift = '1 Example Street, Beispielstadt, USA', vertreter = 'Alex Muster', email = 'verwaltung@example.com', steuernummer = '00-0000000', bank = 'Demo-Bank, IBAN XX00 0000 0000'`);
const [admin] = await q("insert into nutzer (email, name, rolle, passwort) values ('admin@example.com', 'Alex Muster', 'admin', $1) returning id", [hash]);
const firmen = [['Beispiel Badtechnik GmbH (Demo)', 'nord', 'Hamburg', '20095'], ['Muster Reisebedarf GmbH (Demo)', 'sued', 'München', '80331']], partner = [];
for (const [firma, kurz, ort, plz] of firmen) {
  const [p] = await q(`insert into partner (firma, strasse, plz, ort, vertreter, ust_id, kunden_email, kunden_telefon, intern_email, zahlungsarten, lucid, weee, batterie, agb_url, widerruf_url, datenschutz_url, status)
    values ($1, 'Musterstraße 1', $2, $3, 'Kim Beispiel', 'DE000000000', $4, '000 000000', $5, 'Rechnung, Überweisung', 'DEMO', 'DEMO', 'DEMO', 'https://example.com/agb', 'https://example.com/widerruf', 'https://example.com/datenschutz', 'aktiv') returning id`, [firma, plz, ort, `service-${kurz}@example.com`, `bestellung-${kurz}@example.com`]);
  await q("insert into nutzer (email, name, rolle, partner_id, passwort) values ($1, 'Kim Beispiel', 'partner', $2, $3)", [`partner-${kurz}@example.com`, p.id, hash]);
  partner.push(p.id);
}
const produkte = [];
for (const [pid, kennung, name, preis, akku] of [[partner[0], 'demo-tank', 'Demo Po-Dusche mit Tank', 7990, true], [partner[0], 'demo-reise', 'Demo Reisebidet', 4990, true], [partner[1], 'demo-flasche', 'Demo Handflasche', 1490, false]])
  produkte.push((await q(`insert into produkt (partner_id, kennung, name, beschreibung, preis_cent, versand_cent, lieferzeit, bestand, hersteller, eu_verantwortlich, sicherheit, akku, freigegeben_am)
    values ($1,$2,$3,'Erfundenes Produkt zum Ausprobieren.',$4,490,'2 bis 4 Werktage',500,'Demo-Hersteller, Musterstadt','Demo-Stelle, Musterstadt','Demo-Hinweis',$5,now()) returning *`, [pid, kennung, name, preis, akku]))[0]);
const namen = ['Mara Muster', 'Jonas Beispiel', 'Lena Probe', 'Tarek Muster', 'Ida Beispiel', 'Paul Probe', 'Nora Muster', 'Emil Beispiel'], orte = [['10115', 'Berlin'], ['50667', 'Köln'], ['04109', 'Leipzig'], ['70173', 'Stuttgart']];
let i = 0;
for (let m = 5; m >= 0; m--) for (let n = 0; n < 14 - 2 * m; n++, i++) {
  const p = produkte[[0, 2, 1, 0, 2][i % 5]], menge = i % 6 === 5 ? 2 : 1, kunde = namen[i % 8], email = kunde.toLowerCase().replace(' ', '.') + '@example.com', ort = orte[i % 4];
  const erster = new Date(monatPlus(heute(), -m) + '-01T08:00:00Z').getTime(), spanne = Math.min(26 * 864e5, Date.now() - erster - 36e5), am = new Date(Math.min(Date.now() - 6e4, erster + Math.max(0, spanne) * (n + 1) / (15 - 2 * m)));
  const [b] = await q(`insert into bestellung (partner_id, produkt_id, produkt_name, menge, einzel_cent, waren_cent, versand_cent, ust_prozent, kunde_schluessel, kunde_name, kunde_email, kunde_strasse, kunde_plz, kunde_ort, eingang_am)
    values ($1,$2,$3,$4,$5,$6,490,19,$7,$8,$9,'Beispielweg 3',$10,$11,$12) returning id, waren_cent`, [p.partner_id, p.id, p.name, menge, p.preis_cent, p.preis_cent * menge, stempel('kunde', email), kunde, email, ...ort, am]);
  await q('update produkt set bestand = bestand - $2 where id = $1', [p.id, menge]);
  const schritte = m === 0 && n > 9 ? [[], ['annehmen'], ['annehmen', 'bezahlt'], []][n - 10] : i % 13 === 7 ? ['ablehnen'] : i % 11 === 6 ? ['annehmen', 'bezahlt', 'versandt', 'widerruf', 'erstattet'] : i % 9 === 4 ? ['annehmen', 'bezahlt', 'versandt', 'erstattung'] : ['annehmen', 'bezahlt', 'versandt'];
  for (const s of schritte) await aktion(b.id, s, { partnerId: null, nutzerId: admin.id, erstattungCent: Math.round(b.waren_cent / 5), sendungsnummer: s === 'versandt' ? 'DEMO' + b.id : '' });
  await q(`update bestellung set ${['angenommen', 'abgelehnt', 'bezahlt', 'versandt', 'widerrufen', 'erstattet'].map(f => `${f}_am = case when ${f}_am is not null then $2::timestamptz + interval '1 hour' end`).join(', ')} where id = $1`, [b.id, am]);
  if (schritte.length === 1 && schritte[0] === 'annehmen') await q("update bestellung set eingang_am = now() - interval '10 days', angenommen_am = now() - interval '9 days' where id = $1", [b.id]);
  await q("update ereignis set am = $2::timestamptz + interval '1 hour' where bestellung_id = $1", [b.id, am]);
}
await q("insert into widerruf (formular, bestellung_id, nummer, name, email) select gen_random_uuid()::text, id, nummer, kunde_name, kunde_email from bestellung where partner_id = $1 and status = 'versandt' order by id desc limit 1", [partner[0]]);
for (let m = 5; m >= 1; m--) for (const id of partner) {
  try { const r = await stellen(id, monatPlus(heute(), -m)); if (m > 1) await q('update rechnung set bezahlt_am = now() where id = $1 and summe_cent > 0', [r.id]); } catch (e) { console.log(e.message); }
}
console.log('Demo angelegt. Logins: admin@example.com, partner-nord@example.com, partner-sued@example.com');
await pool.end();
