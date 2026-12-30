// Prüft über echtes HTTP gegen eine leere Testdatenbank. TEST_DATABASE_URL muss gesetzt sein.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

const db = process.env.TEST_DATABASE_URL;
if (!db || !/test/.test(new URL(db).pathname)) throw new Error('TEST_DATABASE_URL fehlt, oder der Datenbankname enthält nicht "test".');
Object.assign(process.env, { DATABASE_URL: db, APP_SECRET: 'x'.repeat(40), SETUP_CODE: 'einrichten-1234567890', MAIL_API_KEY: '', MAIL_ABSENDER: '' });
const { q, pool } = await import('../src/db.js');
const { totpCode } = await import('../src/sicherheit.js');
const { cent, heute, monatPlus } = await import('../src/html.js');
const { csv } = await import('../src/seiten/bestellungen.js');
let server, basis, mails = [];
const echtesFetch = globalThis.fetch;

class Browser {
  kekse = new Map();
  async hole(pfad, daten, kopf = {}) {
    const o = { redirect: 'manual', headers: { cookie: [...this.kekse].map(([k, v]) => `${k}=${v}`).join('; '), ...kopf } };
    if (daten) { o.method = 'POST'; o.body = daten instanceof FormData ? daten : new URLSearchParams(daten); o.headers = { origin: basis, referer: basis + pfad, ...o.headers }; }
    const r = await echtesFetch(basis + pfad, o);
    for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); /Max-Age=0/.test(c) ? this.kekse.delete(k) : this.kekse.set(k, v); }
    return { status: r.status, ziel: r.headers.get('location'), text: await r.text(), kopf: r.headers };
  }
  async folge(pfad, daten) { let r = await this.hole(pfad, daten); for (let i = 0; r.ziel && i < 5; i++) r = await this.hole(r.ziel); return r; }
  async zweiFaktor() {
    const r = await this.hole('/zwei-faktor');
    this.geheimnis = /<code>([A-Z2-7 ]+)<\/code>/.exec(r.text)[1].replaceAll(' ', '');
    return this.hole('/zwei-faktor', { code: totpCode(this.geheimnis, Math.floor(Date.now() / 30000)) });
  }
}
const pw = 'ein-langes-passwort', admin = new Browser(), a = new Browser(), b = new Browser(), gast = new Browser();
const stamm = (firma, x) => ({ firma, vertreter: 'Kim', strasse: 'Weg 1', plz: '10115', ort: 'Berlin', land: 'DE', ust_id: 'DE1', kunden_email: x + '@example.com', kunden_telefon: '1', intern_email: x + '-intern@example.com', zahlungsarten: 'Rechnung', lucid: 'L', weee: 'W', batterie: 'B', agb_url: 'https://example.com/a', widerruf_url: 'https://example.com/w', datenschutz_url: 'https://example.com/d' });
const produkt = (kennung, preis, mehr = {}) => ({ name: 'Produkt ' + kennung, kennung, beschreibung: 'Text', preis, ust: '19', versand: '4,90', lieferzeit: '2 Tage', bestand: '50', hersteller: 'H', eu_verantwortlich: 'E', sicherheit: 'S', akku: '1', sichtbar: '1', ...mehr });
const kunde = (preis, mehr = {}) => ({ formular: crypto.randomUUID(), preis, menge: '1', name: 'Mara <b>Muster</b>', email: 'mara@example.com', strasse: 'Weg 2', plz: '10115', ort: 'Berlin', agb: '1', ...mehr });
const bestelle = async (kennung, preis, mehr) => { const r = await gast.hole('/bestellen/' + kennung, kunde(preis, mehr)); assert.equal(r.status, 303, r.text); return (await q('select id from bestellung order by id desc limit 1'))[0].id; };
const freigeben = async id => admin.hole(`/produkte/${id}/freigabe`, { frei: '1', stand: /name="stand" value="(\w+)"/.exec((await admin.hole('/produkte/' + id)).text)[1] });
const schritt = (wer, id, name, mehr = {}) => wer.hole('/bestellungen/' + id, { aktion: name, ...mehr });
const wert = async id => (await q('select netto_cent, provision_cent, status from bestellwert where id = $1', [id]))[0];
let pa, pb, prA, prB, bestA, bestB;

before(async () => {
  await q('drop schema public cascade'); await q('create schema public');
  for (const f of fs.readdirSync('db').sort()) await q(fs.readFileSync('db/' + f, 'utf8'));
  const { behandeln } = await import('../src/app.js');
  server = http.createServer(behandeln); await new Promise(r => server.listen(0, r)); basis = 'http://localhost:' + server.address().port;
  globalThis.fetch = async (url, o) => { mails.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); };
});
after(async () => { server.close(); server.closeAllConnections(); await pool.end(); });

test('Beträge werden richtig gelesen', () => {
  for (const [t, c] of [['79,90', 7990], ['79.9', 7990], ['1.234,50', 123450], ['1.234', 123400], ['12 €', 1200], ['0', 0]]) assert.equal(cent(t), c, t);
  for (const t of ['', '-5', 'abc', '1,234', '1,2,3', '999999999']) assert.throws(() => cent(t), undefined, t);
});
test('CSV führt keine Formeln aus', () => { assert.match(csv([['=1+1', '-5,00', '+49', 'a"b']]), /"'=1\+1";"-5,00";"'\+49";"a""b"/); });

test('Einrichtung geht einmal und nur mit Code', async () => {
  assert.equal((await gast.hole('/')).ziel, '/anmelden');
  const d = { einrichtungscode: 'falsch', name: 'Alex', email: 'Admin@example.com', passwort: pw, passwort2: pw };
  assert.equal((await admin.hole('/einrichten', d)).status, 422);
  assert.equal((await admin.hole('/einrichten', { ...d, einrichtungscode: process.env.SETUP_CODE })).ziel, '/zwei-faktor');
  assert.equal((await admin.hole('/')).ziel, '/zwei-faktor', 'ohne zweiten Faktor kein Zugang');
  assert.equal((await admin.zweiFaktor()).ziel, '/');
  assert.equal((await admin.hole('/')).status, 200);
  assert.equal((await gast.hole('/einrichten')).status, 404);
  assert.equal((await gast.hole('/einrichten', { ...d, einrichtungscode: process.env.SETUP_CODE })).status, 404);
});
test('Partner und Logins', async () => {
  for (const [firma, x, wer] of [['Firma A', 'a', a], ['Firma B', 'b', b]]) {
    const id = (await admin.hole('/partner/neu', stamm(firma, x))).ziel.split('/').pop();
    if (x === 'a') pa = id; else pb = id;
    assert.equal((await admin.hole(`/partner/${id}/status`, { status: 'aktiv' })).status, 303);
    const r = await admin.hole(`/partner/${id}/login`, { name: 'Kim', email: x + '@login.example.com' }), link = /\/zugang\/[\w-]+/.exec(r.text)[0];
    assert.equal((await wer.hole(link, { passwort: 'kurz', passwort2: 'kurz' })).status, 422);
    assert.equal((await wer.hole(link, { passwort: pw, passwort2: pw })).ziel, '/code');
    assert.equal((await new Browser().hole(link)).status, 410, 'Link gilt nur einmal');
    assert.equal((await wer.zweiFaktor()).ziel, '/');
  }
  assert.equal((await q("select count(*) n from partner where status = 'aktiv'"))[0].n, 2);
});
test('Produkte brauchen eine Freigabe, Partner können sie nicht selbst geben', async () => {
  prA = (await a.hole('/produkte/neu', produkt('pa', '79,90'))).ziel.split('/').pop();
  prB = (await b.hole('/produkte/neu', { ...produkt('pb', '14,90'), partner: pa })).ziel.split('/').pop();
  assert.equal((await q('select partner_id from produkt where id = $1', [prB]))[0].partner_id, +pb, 'fremde Partnernummer wird ignoriert');
  assert.equal((await a.hole(`/produkte/${prA}/freigabe`, { frei: '1' })).status, 404);
  for (const id of [prA, prB]) await freigeben(id);
  await a.hole('/produkte/' + prA, produkt('pa', '79,90', { bestand: '40' }));
  assert.ok((await q('select freigegeben_am f from produkt where id = $1', [prA]))[0].f, 'Bestand ändern erhält die Freigabe');
  await a.hole('/produkte/' + prA, produkt('pa', '79,90', { sicherheit: 'neu' }));
  assert.equal((await q('select freigegeben_am f from produkt where id = $1', [prA]))[0].f, null, 'Sicherheitstext ändern hebt sie auf');
  await admin.hole(`/produkte/${prA}/freigabe`, { frei: '1', stand: 'alt' }); assert.equal((await q('select freigegeben_am f from produkt where id = $1', [prA]))[0].f, null, 'veralteter Prüfstand');
  await freigeben(prA); assert.ok((await q('select freigegeben_am f from produkt where id = $1', [prA]))[0].f);
});
test('Bestellungen sind ab Werk geschlossen und öffnen nur vollständig', async () => {
  assert.match((await gast.hole('/bestellen/pa')).text, /Gerade nicht bestellbar/);
  await gast.hole('/bestellen/pa', kunde('7990-490'));
  assert.equal((await q('select count(*) n from bestellung'))[0].n, 0);
  await admin.hole('/einstellungen/start', { offen: '1' });
  assert.equal((await q('select bestellungen_offen o from einstellung'))[0].o, false);
  Object.assign(process.env, { MAIL_API_KEY: 'test', MAIL_ABSENDER: 'x@example.com' });
  await admin.hole('/einstellungen', { firma: 'P LLC', anschrift: 'X', vertreter: 'Alex', email: 'p@example.com', steuernummer: '1', bank: 'IBAN', zahlungsziel_tage: '14', nutzungsbedingungen_url: 'https://example.com/n', datenschutz_url: 'https://example.com/d', impressum_url: 'https://example.com/i' });
  await Promise.all([1, 2].map(() => admin.hole('/einstellungen/start', { offen: '1' })));
  assert.equal((await q('select bestellungen_offen o from einstellung'))[0].o, true);
});
test('Bestellen: Eingaben, Preisänderung, Doppelklick, Nachrichten', async () => {
  assert.equal((await gast.hole('/bestellen/pa', kunde('7990-490', { plz: '1' }))).status, 422);
  assert.equal((await gast.hole('/bestellen/pa', kunde('7990-490', { agb: '' }))).status, 422);
  assert.match((await gast.hole('/bestellen/pa', kunde('100-490'))).text, /Preis eben geändert/);
  const d = kunde('7990-490'), [r1, r2] = await Promise.all([gast.hole('/bestellen/pa', d), gast.hole('/bestellen/pa', d)]);
  assert.equal(r1.ziel, r2.ziel);
  const z = await q('select id, waren_cent from bestellung'); assert.equal(z.length, 1); bestA = z[0].id;
  assert.equal((await q('select bestand from produkt where id = $1', [prA]))[0].bestand, 49);
  assert.equal(mails.length, 2); assert.deepEqual(mails.map(m => m.to[0]).sort(), ['a-intern@example.com', 'mara@example.com']);
  assert.match((await gast.hole(r1.ziel)).text, /B-1001/);
  assert.equal((await gast.hole('/bestellt/B-1001_falsch')).status, 404);
  bestB = await bestelle('pb', '1490-490');
});
test('Ein Partner kommt nicht an fremde Daten', async () => {
  const k = (await q('select kunde_schluessel k from bestellung where id = $1', [bestB]))[0].k;
  const f = new FormData(); f.set('art', 'Sonstiges'); f.set('datei', new File(['%PDF-1.4 geheim'], 'x.pdf'));
  assert.equal((await b.hole(`/produkte/${prB}/nachweis`, f)).status, 303);
  const [n] = await q('select id from nachweis');
  for (const p of ['/bestellungen/' + bestB, '/produkte/' + prB, '/nachweise/' + n.id, '/partner', '/partner/' + pa, '/einstellungen', '/nachrichten']) assert.equal((await a.hole(p)).status, 404, p);
  assert.equal((await schritt(a, bestB, 'annehmen')).status, 404);
  assert.equal((await a.hole('/produkte/' + prB, produkt('pb', '1,00'))).status, 404);
  assert.equal((await a.hole(`/nachweise/${n.id}/loeschen`, {})).status, 404);
  assert.equal((await a.hole(`/bestellungen/${bestA}/anonym`, {})).status, 404);
  for (const p of ['/bestellungen', '/bestellungen.csv', '/produkte', '/']) assert.doesNotMatch((await a.hole(p)).text, /Firma B|Produkt pb|B-1002/, p);
  // Derselbe Kunde kauft bei beiden: A sieht nur die eigene Bestellung.
  const seite = (await a.hole('/kunden/' + k)).text; assert.match(seite, /B-1001/); assert.doesNotMatch(seite, /B-1002/);
  assert.match((await b.hole('/nachweise/' + n.id)).text, /geheim/);
  const boese = new FormData(); boese.set('datei', new File(['<script>'], 'x.pdf')); await b.hole(`/produkte/${prB}/nachweis`, boese);
  assert.equal((await q('select count(*) n from nachweis'))[0].n, 1, 'nur echte PDF und Bilder');
});
test('Eingaben werden maskiert, fremde Herkunft wird abgelehnt', async () => {
  const r = await a.hole('/bestellungen/' + bestA);
  assert.match(r.text, /Mara &lt;b&gt;Muster/); assert.doesNotMatch(r.text, /<b>Muster/); assert.match(r.kopf.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await admin.hole('/einstellungen/start', {}, { origin: 'https://boese.example' })).status, 403);
  assert.equal((await admin.hole('/einstellungen/start', {}, { origin: 'null' })).status, 403);
});
test('Provision: Startsatz, Mindestbetrag, Erstattung, Widerruf, Korrektur', async () => {
  assert.equal((await schritt(a, bestA, 'versandt')).status, 303); assert.equal((await wert(bestA)).status, 'eingegangen', 'erst annehmen');
  await schritt(a, bestA, 'annehmen'); assert.equal((await wert(bestA)).provision_cent, 0);
  await schritt(a, bestA, 'bezahlt'); assert.deepEqual(await wert(bestA), { netto_cent: 6714, provision_cent: 671, status: 'bezahlt' });
  await schritt(b, bestB, 'annehmen'); await schritt(b, bestB, 'versandt'); await schritt(b, bestB, 'bezahlt');
  assert.deepEqual(await wert(bestB), { netto_cent: 1252, provision_cent: 200, status: 'versandt' });
  await q("update bestellung set bezahlt_am = now() - interval '4 months' where id = $1", [bestA]);
  const spaet = await bestelle('pa', '7990-490'); await schritt(a, spaet, 'annehmen'); await schritt(a, spaet, 'bezahlt');
  assert.equal((await wert(spaet)).provision_cent, 806, 'nach drei Monaten 12 %');
  await schritt(a, spaet, 'versandt'); await schritt(a, spaet, 'erstattung', { betrag: '99' }); assert.equal((await wert(spaet)).provision_cent, 806);
  await schritt(a, spaet, 'erstattung', { betrag: '39,95' }); assert.deepEqual(await wert(spaet), { netto_cent: 3357, provision_cent: 403, status: 'versandt' });
  await schritt(a, spaet, 'widerruf'); assert.equal((await wert(spaet)).provision_cent, 0);
  assert.equal((await a.hole(`/bestellungen/${spaet}/zurueck`, {})).status, 404);
  await admin.hole(`/bestellungen/${spaet}/zurueck`, {}); assert.equal((await wert(spaet)).provision_cent, 403);
});
test('Zwei gleichzeitige Klicks buchen nur einmal', async () => {
  const id = await bestelle('pa', '7990-490', { menge: '2' }), vorher = (await q('select bestand from produkt where id = $1', [prA]))[0].bestand;
  await Promise.all([1, 2, 3].map(() => schritt(a, id, 'ablehnen')));
  assert.equal((await q('select bestand from produkt where id = $1', [prA]))[0].bestand, vorher + 2);
  assert.equal((await q('select count(*) n from ereignis where bestellung_id = $1', [id]))[0].n, 1);
});
test('Rechnung: nur abgeschlossene Monate, einmalig, Gutschrift und Storno', async () => {
  const monat = monatPlus(heute(), -4), letzter = monatPlus(heute(), -1), summe = async () => (await q('select summe_cent s from rechnung order by id desc limit 1'))[0].s;
  await admin.hole('/rechnungen/stellen', { partner: pa, monat: heute().slice(0, 7) }); assert.equal((await q('select count(*) n from rechnung'))[0].n, 0);
  await q(`update bestellung set bezahlt_am = ($2 || '-15')::timestamp where id = $1`, [bestA, monat]);
  await Promise.all([1, 2].map(() => admin.hole('/rechnungen/stellen', { partner: pa, monat })));
  const r = await q('select * from rechnung'); assert.equal(r.length, 1); assert.equal(r[0].summe_cent, 671); assert.match(r[0].nummer, /^PF-\d{4}-0001$/);
  const s = (await a.hole('/rechnungen/' + r[0].id)).text; assert.match(s, /Reverse Charge/); assert.match(s, /P LLC/);
  assert.equal((await b.hole('/rechnungen/' + r[0].id)).status, 404); assert.equal((await a.hole(`/rechnungen/${r[0].id}/zahlung`, {})).status, 404);
  // Widerruf nach der Rechnung: Gutschrift im nächsten Lauf, danach ist nichts mehr offen.
  await schritt(a, bestA, 'versandt'); await schritt(a, bestA, 'widerruf');
  await admin.hole('/rechnungen/stellen', { partner: pa, monat: letzter }); assert.equal(await summe(), -671);
  await admin.hole(`/rechnungen/${(await q('select max(id) id from rechnung'))[0].id}/storno`, {}); assert.equal(await summe(), 671);
  await admin.hole('/rechnungen/stellen', { partner: pa, monat: letzter }); assert.equal(await summe(), -671);
  assert.equal((await q('select sum(betrag_cent) s from rechnungsposition where bestellung_id = $1', [bestA]))[0].s, 0);
});
test('Gegenseitige Sperren: Zahlungen und Rechnungen gleichzeitig', async () => {
  const monat = monatPlus(heute(), -2);
  for (let i = 0; i < 12; i++) {
    const ids = [await bestelle('pb', '1490-490'), await bestelle('pb', '1490-490')];
    for (const id of ids) await schritt(b, id, 'annehmen');
    await q(`update bestellung set bezahlt_am = ($2 || '-10')::timestamp, provision_bp = 1200, mindest_cent = 200 where id = $1`, [ids[0], monat]);
    const r = await Promise.all([admin.hole('/rechnungen/stellen', { partner: pb, monat }), ...ids.map(id => schritt(b, id, 'bezahlt')), schritt(b, ids[1], 'stornieren')]);
    assert.ok(r.every(x => x.status === 303), r.map(x => x.status).join());
    const [o] = await q("select id from rechnung where partner_id = $1 and art = 'rechnung' and not storniert order by id desc limit 1", [pb]);
    if (o) await admin.hole(`/rechnungen/${o.id}/storno`, {});
    await q('delete from versuch');
  }
  // Nach dem Storno taucht die Bestellung nicht in einem früheren Monat auf.
  const vorher = (await q('select count(*) n from rechnung'))[0].n;
  await admin.hole('/rechnungen/stellen', { partner: pb, monat: monatPlus(heute(), -5) }); assert.equal((await q('select count(*) n from rechnung'))[0].n, vorher);
});
test('Funde aus der Prüfung bleiben behoben', async () => {
  // Fremde Adresse im Pfad
  assert.equal((await admin.hole('//boese.example/einstellungen/start', { offen: '' }, { origin: 'http://boese.example' })).status, 403);
  // Bestand: Verkauf während das Formular offen ist
  await q('update produkt set bestand = 5 where id = $1', [prA]); await bestelle('pa', '7990-490', { menge: '4' });
  await a.hole('/produkte/' + prA, produkt('pa', '79,90', { sicherheit: 'neu', bestand: '5', bestand_alt: '5', lieferzeit: '3 Tage' }));
  assert.equal((await q('select bestand from produkt where id = $1', [prA]))[0].bestand, 1);
  // Doppeltes Speichern bucht nur einmal, ein echter Konflikt wird gemeldet
  const lager = async () => (await q('select bestand from produkt where id = $1', [prA]))[0].bestand, form = (bestand, bestand_alt) => a.hole('/produkte/' + prA, produkt('pa', '79,90', { sicherheit: 'neu', bestand, bestand_alt }));
  await Promise.all([form('15', '1'), form('15', '1')]); assert.equal(await lager(), 15);
  const konflikt = await form('20', '18'); assert.equal(konflikt.status, 422); assert.match(konflikt.text, /name="bestand_alt" value="15"/); assert.equal(await lager(), 15);
  await form('1', '15'); assert.equal(await lager(), 1);
  const zuviel = await gast.hole('/bestellen/pa', kunde('7990-490', { menge: '5' })); assert.equal(zuviel.status, 422); assert.match(zuviel.text, /data-summe>84,80/);
  // Provision bleibt nach Eingabefehler stehen
  const r = await admin.hole('/partner/' + pa, { ...stamm('Firma A', 'a'), agb_url: 'kaputt', provision: '15,00', mindest: '2,00', start: '10,00', start_monate: '3' }); assert.equal(r.status, 422); assert.match(r.text, /value="15,00"/);
  // Akku-Registrierung darf nicht verschwinden, gelöschter Nachweis hebt die Freigabe auf
  assert.equal((await b.hole('/unternehmen', { ...stamm('Firma B', 'b'), weee: '' })).status, 422);
  const [n] = await q('select id from nachweis'); await b.hole(`/nachweise/${n.id}/loeschen`, {}); assert.equal((await q('select freigegeben_am f from produkt where id = $1', [prB]))[0].f, null);
  assert.match((await gast.hole('/bestellen/pb', { menge: '1' })).text, /Gerade nicht bestellbar/);
  await freigeben(prB);
  // Doppelte E-Mail zeigt die Meldung statt einer 404
  await admin.hole(`/partner/${pb}/login`, { name: 'X', email: 'b@login.example.com' }, { referer: `${basis}/partner/${pb}/login` });
  const zurueck = await admin.folge(`/partner/${pb}/login`); assert.equal(zurueck.status, 200); assert.match(zurueck.text, /schon einen Login/);
  // Doppelklick auf bezahlt
  const [re] = await q("select id from rechnung where art = 'rechnung' and not storniert limit 1"); await Promise.all([1, 2].map(() => admin.hole(`/rechnungen/${re.id}/zahlung`, { bezahlt: '1' }))); assert.ok((await q('select bezahlt_am b from rechnung where id = $1', [re.id]))[0].b);
  // Kennung mit führender Null
  const id = (await b.hole('/produkte/neu', produkt('0815', '10,00'))).ziel.split('/').pop(); await freigeben(id); assert.match((await gast.hole('/bestellen/0815')).text, /Produkt 0815 bestellen/);
  // Link aus der E-Mail überlebt die Anmeldung
  const neu = new Browser(); await neu.hole('/bestellungen/' + bestB); await neu.hole('/anmelden', { email: 'b@login.example.com', passwort: pw }); await q("update nutzer set totp_schritt = 0 where email = 'b@login.example.com'");
  assert.equal((await neu.hole('/code', { code: totpCode(b.geheimnis, Math.floor(Date.now() / 30000)) })).ziel, '/bestellungen/' + bestB);
});
test('Hinweis auf lange unbezahlte Bestellungen', async () => {
  const id = await bestelle('pa', '7990-490'); await schritt(a, id, 'annehmen');
  const nr = (await q('select nummer from bestellung where id = $1', [id]))[0].nummer, liste = async wer => (await wer.hole('/bestellungen?status=unbezahlt')).text;
  assert.doesNotMatch(await liste(a), new RegExp(nr)); assert.doesNotMatch((await a.hole('/')).text, /nicht als bezahlt gemeldet/);
  await q("update bestellung set angenommen_am = now() - interval '8 days' where id = $1", [id]);
  for (const wer of [a, admin]) { assert.match(await liste(wer), new RegExp(nr)); assert.match((await wer.hole('/')).text, /1 Bestellung ist seit über sieben Tagen/); assert.match((await wer.hole('/bestellungen/' + id)).text, /Seit über sieben Tagen/); }
  assert.doesNotMatch(await liste(b), new RegExp(nr)); assert.equal((await a.hole('/bestellungen.csv?status=unbezahlt')).text.split('\r\n').length, 2);
  await schritt(a, id, 'bezahlt'); assert.doesNotMatch(await liste(admin), new RegExp(nr));
});
test('Widerruf: Formular, Bestätigung, Zuordnung, Übersicht', async () => {
  await q('update produkt set bestand = 50');
  const id = await bestelle('pa', '7990-490'), nr = (await q('select nummer from bestellung where id = $1', [id]))[0].nummer;
  const seite = (await gast.hole('/widerruf?nummer=' + nr)).text; assert.match(seite, /Widerruf bestätigen/); assert.ok(seite.includes(`value="${nr}"`));
  assert.match((await gast.hole('/bestellen/pa')).text, /Vertrag widerrufen/);
  const d = (mehr = {}) => ({ formular: crypto.randomUUID(), name: 'Mara <i>M</i>', nummer: nr.toLowerCase(), email: 'MARA@example.com', umfang: '', ...mehr }), erste = d();
  assert.equal((await gast.hole('/widerruf', d({ email: 'x' }))).status, 422);
  const r = await gast.hole('/widerruf', erste); assert.equal(r.status, 303);
  assert.equal((await gast.hole('/widerruf', erste)).ziel, r.ziel, 'Doppelklick');
  const ok = (await gast.hole(r.ziel)).text; assert.match(ok, /Dein Widerruf ist eingegangen/); assert.doesNotMatch(ok, /<i>M/);
  assert.equal((await gast.hole(r.ziel.replace(/_.*/, '_falsch'))).status, 404);
  const post = await q("select an, inhalt from mail where bestellung_id = $1 and betreff like '%iderruf%' order by id", [id]);
  assert.deepEqual(post.map(m => m.an), ['mara@example.com', 'a-intern@example.com']); assert.match(post[0].inhalt, /Eingegangen am: \d/); assert.match(post[0].inhalt, /widerrufe ich/);
  assert.match((await a.hole('/')).text, /1 Widerruf ist noch nicht erledigt/); assert.doesNotMatch((await b.hole('/')).text, /noch nicht erledigt/);
  assert.match((await a.hole('/bestellungen/' + id)).text, /Der Kunde hat am/); assert.ok(!(await b.hole('/widerrufe')).text.includes(nr));
  await gast.hole('/widerruf', d({ email: 'fremd@example.com' })); // Nummer stimmt, E-Mail nicht: nur PoFernweh sieht es
  assert.equal((await q('select count(*) n from widerruf where bestellung_id = $1', [id]))[0].n, 1);
  assert.match((await admin.hole('/widerrufe')).text, /nicht gefunden/); assert.ok(!(await a.hole('/widerrufe')).text.includes('fremd@'));
  const [w, fremd] = await q('select id from widerruf order by id');
  assert.equal((await b.hole(`/widerrufe/${w.id}/erledigt`, {})).status, 404); assert.equal((await a.hole(`/widerrufe/${fremd.id}/erledigt`, {})).status, 404);
  assert.equal((await a.hole(`/widerrufe/${w.id}/erledigt`, {})).status, 303); await admin.hole(`/widerrufe/${fremd.id}/erledigt`, {});
  assert.doesNotMatch((await admin.hole('/')).text, /noch nicht erledigt/);
  await schritt(a, id, 'ablehnen'); await admin.hole(`/bestellungen/${id}/anonym`, {});
  assert.equal((await q('select count(*) n from widerruf where bestellung_id = $1', [id]))[0].n, 0);
});
test('Löschfrist: Bestellungen nach drei vollen Jahren werden gemeldet', async () => {
  const id = await bestelle('pa', '7990-490'), nr = (await q('select nummer from bestellung where id = $1', [id]))[0].nummer, setzen = sql => q(`update bestellung set eingang_am = ${sql} where id = $1`, [id]);
  await setzen("date_trunc('year', now()) - interval '3 years' + interval '1 day'"); assert.ok(!(await admin.hole('/bestellungen?status=frist')).text.includes(nr));
  await setzen("date_trunc('year', now()) - interval '3 years 1 day'"); assert.ok((await admin.hole('/bestellungen?status=frist')).text.includes(nr)); assert.match((await admin.hole('/')).text, /Löschfrist erreicht/);
  assert.doesNotMatch((await a.hole('/')).text, /Löschfrist erreicht/); await schritt(a, id, 'ablehnen');
});
test('Kundendaten löschen entfernt alles Persönliche, Beträge bleiben', async () => {
  await admin.hole(`/bestellungen/${bestB}/anonym`, {});
  const [z] = await q('select b::text t, waren_cent from bestellung b where id = $1', [bestB]); assert.doesNotMatch(z.t, /mara|Muster|Weg 2/i); assert.equal(z.waren_cent, 1490);
  assert.equal((await q('select count(*) n from mail where bestellung_id = $1', [bestB]))[0].n, 0);
  assert.equal((await admin.hole('/bestellungen/' + bestB)).status, 200);
});
test('Anmeldung: Code gilt einmal, Sperre wirkt sofort, Versuche sind begrenzt', async () => {
  const neu = new Browser(); await neu.hole('/anmelden', { email: 'A@login.example.com', passwort: pw });
  assert.equal((await neu.hole('/bestellungen')).ziel, '/code');
  assert.equal((await neu.hole('/code', { code: totpCode(a.geheimnis, (await q("select totp_schritt s from nutzer where email = 'a@login.example.com'"))[0].s) })).status, 422, 'schon benutzter Code');
  const [n] = await q("select id from nutzer where email = 'a@login.example.com'");
  await admin.hole(`/partner/${pa}/login/${n.id}`, { was: 'sperren' }); assert.equal((await a.hole('/')).ziel, '/anmelden');
  let r; for (let i = 0; i < 11; i++) r = await new Browser().hole('/anmelden', { email: 'b@login.example.com', passwort: 'falsch' }); assert.match(r.text, /Zu viele Versuche/);
});
test('Alle Seiten laden, für Verwaltung und Partner', async () => {
  for (const [wer, pfade] of [[admin, ['/', '/bestellungen', '/bestellungen?status=versandt&monat=2026-12&suche=x', '/kunden', '/kunden?suche=mara', '/partner', '/partner/neu', '/partner/' + pb, '/produkte', '/produkte/neu', '/produkte/' + prA, '/rechnungen', '/rechnungen?partner=' + pa, '/nachrichten', '/widerrufe', '/einstellungen', '/konto', '/bestellen/pa']], [b, ['/', '/bestellungen', '/kunden', '/produkte', '/produkte/neu', '/rechnungen', '/widerrufe', '/unternehmen', '/konto']]])
    for (const p of pfade) { const r = await wer.hole(p); assert.equal(r.status, 200, p); assert.doesNotMatch(r.text, /undefined|\[object|NaN/, p); }
});
