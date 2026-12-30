import crypto from 'node:crypto';
import { q, tx } from '../db.js';
import { html, euro, betrag, cent, ganz, zeit, Eingabefehler, NichtGefunden } from '../html.js';
import { feld, wahl, haken, leer, tabelle, hinweis } from '../layout.js';
import { protokoll } from './verwaltung.js';

const ARTEN = ['EU-Konformitätserklärung', 'Prüfbericht elektrische Sicherheit', 'Prüfbericht Akku', 'Bedienungsanleitung', 'Produktfoto', 'Typenschild oder Verpackung', 'Sonstiges'];
const frei = ['preis_cent', 'versand_cent', 'lieferzeit', 'bestand', 'sichtbar']; // darf der Partner ändern, ohne dass die Freigabe erlischt
export function fehltFuerFreigabe(p, partner) {
  const fehlt = [];
  for (const [f, n] of [['beschreibung', 'Beschreibung'], ['hersteller', 'Hersteller mit Anschrift'], ['eu_verantwortlich', 'Verantwortliche Stelle in der EU'], ['sicherheit', 'Warn- und Sicherheitshinweise'], ['lieferzeit', 'Lieferzeit']]) if (!p[f]) fehlt.push(n);
  if (p.akku) for (const [f, n] of [['weee', 'WEEE-Nummer des Partners'], ['batterie', 'Batterie-Registrierung des Partners']]) if (!partner[f]) fehlt.push(n);
  return fehlt;
}
const formFelder = p => html`<fieldset><legend>Produkt</legend>${feld('name', 'Name', p.name, { pflicht: true, max: 120 })}${feld('kennung', 'Kennung für den Link', p.kennung, { pflicht: true, max: 60, hilfe: 'Kleinbuchstaben, Zahlen und Bindestrich, zum Beispiel reisebidet-blau' })}${feld('beschreibung', 'Beschreibung', p.beschreibung, { mehr: 4, breit: true })}${feld('artikelnummer', 'Artikelnummer', p.artikelnummer)}${feld('ean', 'EAN', p.ean, { max: 20 })}</fieldset>
<fieldset><legend>Preis und Versand</legend>${feld('preis', 'Verkaufspreis brutto in €', p.preis, { zahl: 'decimal', pflicht: true })}${wahl('ust', 'Umsatzsteuer', [[19, '19 %'], [7, '7 %'], [0, '0 %']], p.ust ?? 19)}${feld('versand', 'Versandkosten brutto in €', p.versand ?? '0,00', { zahl: 'decimal', pflicht: true })}${feld('lieferzeit', 'Lieferzeit', p.lieferzeit, { hilfe: 'Zum Beispiel: 2 bis 4 Werktage' })}${feld('bestand', 'Verfügbare Stückzahl', p.bestand ?? 0, { zahl: 'numeric', pflicht: true })}<input type="hidden" name="bestand_alt" value="${p.bestand_alt ?? p.bestand ?? 0}"></fieldset>
<fieldset><legend>Produktsicherheit</legend>${feld('hersteller', 'Hersteller mit Anschrift und E-Mail', p.hersteller, { mehr: 2, max: 1000 })}${feld('eu_verantwortlich', 'Verantwortliche Stelle in der EU mit Anschrift', p.eu_verantwortlich, { mehr: 2, max: 1000 })}${feld('sicherheit', 'Warn- und Sicherheitshinweise', p.sicherheit, { mehr: 3, breit: true })}</fieldset>
${haken('akku', 'Das Produkt hat einen Akku oder eine Batterie', p.akku)}${haken('sichtbar', 'Produkt anbieten', p.sichtbar)}`;
function lesen(ctx) {
  const p = { name: ctx.f('name').slice(0, 120), kennung: ctx.f('kennung').toLowerCase(), beschreibung: ctx.f('beschreibung'), artikelnummer: ctx.f('artikelnummer').slice(0, 100), ean: ctx.f('ean').slice(0, 20), preis_cent: cent(ctx.f('preis'), 'Verkaufspreis'), ust_prozent: Number(ctx.f('ust')), versand_cent: cent(ctx.f('versand'), 'Versandkosten'), lieferzeit: ctx.f('lieferzeit').slice(0, 100), bestand: ganz(ctx.f('bestand'), 'Stückzahl', 0, 100000), hersteller: ctx.f('hersteller').slice(0, 1000), eu_verantwortlich: ctx.f('eu_verantwortlich').slice(0, 1000), sicherheit: ctx.f('sicherheit'), akku: ctx.f('akku') === '1', sichtbar: ctx.f('sichtbar') === '1' };
  if (!p.name) throw new Eingabefehler('Bitte einen Namen eintragen.');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.kennung) || p.kennung.length > 60) throw new Eingabefehler('Kennung: Bitte nur Kleinbuchstaben, Zahlen und einzelne Bindestriche verwenden.');
  if (![0, 7, 19].includes(p.ust_prozent)) throw new Eingabefehler('Bitte einen Umsatzsteuersatz auswählen.');
  if (p.preis_cent < 100) throw new Eingabefehler('Der Verkaufspreis muss mindestens 1,00 € betragen.');
  return p;
}
const formWerte = p => ({ ...p, preis: betrag(p.preis_cent), versand: betrag(p.versand_cent), ust: p.ust_prozent });
const eingaben = ctx => ({ ...Object.fromEntries(['name', 'kennung', 'beschreibung', 'artikelnummer', 'ean', 'preis', 'ust', 'versand', 'lieferzeit', 'bestand', 'bestand_alt', 'hersteller', 'eu_verantwortlich', 'sicherheit'].map(f => [f, ctx.f(f)])), akku: ctx.f('akku') === '1', sichtbar: ctx.f('sichtbar') === '1' });
const doppelt = e => { if (e.code === '23505') throw new Eingabefehler('Diese Kennung gibt es schon. Bitte eine andere wählen.'); throw e; };
const abfangen = async (arbeit, zeigen) => { try { return await arbeit(); } catch (e) { if (e instanceof Eingabefehler) return zeigen(e.message); throw e; } };
const laden = async (ctx, id, dbq = q, sperre = '') => { const [p] = await dbq('select * from produkt where id = $1 and ($2::bigint is null or partner_id = $2) ' + sperre, [id, ctx.partnerId]); if (!p) throw new NichtGefunden(); return p; };

// Fingerabdruck des geprüften Stands. Ändert der Partner währenddessen etwas, gilt der Klick auf „Freigeben“ nicht.
const stand = (p, n) => crypto.createHash('sha256').update(JSON.stringify([p.name, p.beschreibung, p.hersteller, p.eu_verantwortlich, p.sicherheit, p.akku, p.ean, p.artikelnummer, p.ust_prozent, n.map(x => x.id)])).digest('hex');
async function neuSeite(ctx, werte, fehler) {
  const partner = ctx.admin ? await q('select id, firma from partner order by firma') : [];
  if (ctx.admin && !partner.length) throw new Eingabefehler('Lege zuerst einen Partner an.');
  return ctx.seite('Neues Produkt', html`${hinweis(fehler)}<form method="post" action="/produkte/neu" class="karte felder">${ctx.admin && wahl('partner', 'Partner', partner.map(p => [p.id, p.firma]), werte.partner)}${formFelder(werte)}<button class="knopf">Produkt anlegen</button></form>`, fehler ? 422 : 200);
}
const eintrag = (ctx, p, partner) => '{ ' + Object.entries({ haendler: partner.firma, url: `${ctx.basis}/bestellen/${p.kennung}`, preis: betrag(p.preis_cent) + ' €', versand: betrag(p.versand_cent) + ' €', lieferzeit: p.lieferzeit }).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ') + ' }';
async function produktSeite(ctx, id, fehler, werte) {
  const p = await laden(ctx, id), [partner] = await q('select * from partner where id = $1', [p.partner_id]), fehlt = fehltFuerFreigabe(p, partner);
  const nachweise = await q('select id, art, dateiname, groesse, erstellt_am from nachweis where produkt_id = $1 order by id desc', [id]);
  return ctx.seite(p.name, html`${hinweis(fehler)}<section class="karte"><h2>${p.freigegeben_am ? 'Freigegeben' : 'Noch nicht freigegeben'}</h2>${ctx.admin && html`<p>Partner: <a href="/partner/${partner.id}">${partner.firma}</a></p>`}
${fehlt.length ? html`<p>Für die Freigabe fehlt noch: ${fehlt.join(', ')}.</p>` : !p.freigegeben_am && html`<p>Alle Angaben sind da. ${ctx.admin ? 'Prüfe die Nachweise unten und gib das Produkt frei.' : 'PoFernweh prüft jetzt die Nachweise.'}</p>`}
${ctx.admin && html`<div class="schritte"><form method="post" action="/produkte/${id}/freigabe"><input type="hidden" name="frei" value="${p.freigegeben_am ? '' : '1'}"><input type="hidden" name="stand" value="${stand(p, nachweise)}"><button class="knopf ${p.freigegeben_am ? 'zweit' : ''}" ${!p.freigegeben_am && fehlt.length ? html`disabled` : ''}>${p.freigegeben_am ? 'Freigabe zurückziehen' : 'Freigeben'}</button></form><a class="knopf zweit" href="/bestellen/${p.kennung}">Bestellseite ansehen</a></div>
${p.freigegeben_am && html`<p class="klein">Eintrag für <code>partner.js</code> auf der Website, hinter dem Namen des Modells. Nach jeder Änderung von Preis, Versand oder Lieferzeit neu übernehmen:</p><pre class="eintrag">${eintrag(ctx, p, partner)}</pre>`}`}</section>
<section class="karte"><h2>Nachweise und Bilder</h2>${nachweise.length ? tabelle([['Art', n => n.art], ['Datei', n => html`<a href="/nachweise/${n.id}">${n.dateiname}</a>`], ['Größe', n => Math.ceil(n.groesse / 1024).toLocaleString('de-DE') + ' KB', 'r'], ['Hochgeladen', n => zeit(n.erstellt_am)], ['', n => html`<form method="post" action="/nachweise/${n.id}/loeschen" data-frage="Diese Datei löschen?"><button class="link">Löschen</button></form>`]], nachweise) : leer('Noch keine Datei.')}
<form method="post" action="/produkte/${id}/nachweis" enctype="multipart/form-data" class="filter">${wahl('art', 'Art', ARTEN.map(a => [a, a]))}<label class="feld"><span>Datei (PDF, JPG, PNG oder WebP, bis 4 MB)</span><input type="file" name="datei" data-max="4000000" accept=".pdf,.jpg,.jpeg,.png,.webp" required></label><button class="knopf zweit">Hochladen</button></form></section>
<form method="post" action="/produkte/${id}" class="karte felder"><h2>Angaben</h2>${formFelder(werte || formWerte(p))}<button class="knopf">Speichern</button>${!ctx.admin && html`<p class="klein">Preis, Versand, Lieferzeit und Stückzahl kannst du jederzeit ändern. Nach anderen Änderungen prüft PoFernweh das Produkt neu.</p>`}</form>`, fehler ? 422 : 200);
}
// Der Dateityp wird am Inhalt erkannt, nicht am Namen.
const typ = b => b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;

export default [
  ['GET', '/produkte', 'nutzer', async ctx => {
    const z = await q('select r.*, p.firma from produkt r join partner p on p.id = r.partner_id where ($1::bigint is null or partner_id = $1) order by r.freigegeben_am is not null, r.name', [ctx.partnerId]);
    return ctx.seite('Produkte', html`<p><a class="knopf" href="/produkte/neu">Produkt anlegen</a></p>${z.length ? tabelle([['Produkt', p => html`<a href="/produkte/${p.id}">${p.name}</a>`], ...(ctx.admin ? [['Partner', p => p.firma]] : []), ['Preis', p => euro(p.preis_cent), 'r'], ['Bestand', p => p.bestand, 'r'], ['Angebot', p => p.sichtbar ? 'an' : 'aus'], ['Freigabe', p => p.freigegeben_am ? 'freigegeben' : 'offen']], z) : leer('Noch keine Produkte.')}`);
  }],
  ['GET', '/produkte/neu', 'nutzer', ctx => neuSeite(ctx, { sichtbar: true, partner: ctx.url.searchParams.get('partner') })],
  ['POST', '/produkte/neu', 'nutzer', ctx => abfangen(async () => {
    const p = lesen(ctx), partnerId = ctx.admin ? ganz(ctx.f('partner'), 'Partner', 1, 999999999) : ctx.partnerId;
    if (!(await q('select 1 from partner where id = $1', [partnerId])).length) throw new Eingabefehler('Bitte einen Partner auswählen.');
    const w = { partner_id: partnerId, ...p }, k = Object.keys(w);
    const [{ id }] = await q(`insert into produkt (${k.join(', ')}) values (${k.map((_, i) => '$' + (i + 1)).join(', ')}) returning id`, k.map(f => w[f])).catch(doppelt);
    await protokoll(ctx, 'Produkt angelegt: ' + p.name, q, partnerId);
    ctx.melden('Produkt angelegt. Lade jetzt die Nachweise hoch.');
    return ctx.weiter('/produkte/' + id);
  }, f => neuSeite(ctx, { ...eingaben(ctx), partner: ctx.f('partner') }, f))],
  ['GET', '/produkte/:id', 'nutzer', (ctx, id) => produktSeite(ctx, id)],
  ['POST', '/produkte/:id', 'nutzer', (ctx, id) => { let bestandJetzt; return abfangen(async () => {
    const neu = lesen(ctx), eingabe = neu.bestand;
    const erloschen = await tx(async t => {
      const alt = await laden(ctx, id, t, 'for update');
      // Während das Formular offen war, können Bestellungen eingegangen sein. Doppeltes Absenden darf nichts ändern.
      const gezeigt = ganz(ctx.f('bestand_alt') || String(alt.bestand), 'Stückzahl', 0, 100000);
      if (eingabe === gezeigt) neu.bestand = alt.bestand;
      else if (alt.bestand !== gezeigt && alt.bestand !== eingabe) {
        bestandJetzt = alt.bestand;
        throw new Eingabefehler(`Der Bestand hat sich inzwischen geändert und liegt jetzt bei ${alt.bestand} Stück. Bitte prüfe die Stückzahl und speichere noch einmal.`);
      }
      const geaendert = Object.keys(neu).filter(f => alt[f] !== neu[f]);
      const [partner] = await t('select * from partner where id = $1', [alt.partner_id]);
      const weg = !!alt.freigegeben_am && (fehltFuerFreigabe(neu, partner).length > 0 || (!ctx.admin && geaendert.some(f => !frei.includes(f)))), k = Object.keys(neu);
      await t(`update produkt set ${k.map((f, i) => `${f} = $${i + 3}`).join(', ')}, freigegeben_am = case when $2 then null else freigegeben_am end where id = $1`, [id, weg, ...k.map(f => neu[f])]);
      if (geaendert.length) await protokoll(ctx, `Produkt geändert: ${neu.name} (${geaendert.join(', ')})`, t, alt.partner_id);
      return weg;
    }).catch(doppelt);
    ctx.melden(erloschen ? 'Gespeichert. Das Produkt braucht jetzt eine neue Freigabe.' : 'Gespeichert.');
    return ctx.weiter('/produkte/' + id);
  }, f => produktSeite(ctx, id, f, { ...eingaben(ctx), ...(bestandJetzt === undefined ? {} : { bestand: bestandJetzt, bestand_alt: bestandJetzt }) })); }],
  ['POST', '/produkte/:id/freigabe', 'admin', async (ctx, id) => {
    const p = await laden(ctx, id), an = ctx.f('frei') === '1', [partner] = await q('select * from partner where id = $1', [p.partner_id]);
    if (an && fehltFuerFreigabe(p, partner).length) throw new Eingabefehler('Für die Freigabe fehlen noch Angaben.');
    await tx(async t => {
      const jetzt = await laden(ctx, id, t, 'for update');
      if (an && ctx.f('stand') !== stand(jetzt, await t('select id from nachweis where produkt_id = $1 order by id desc', [id]))) throw new Eingabefehler('Das Produkt hat sich gerade geändert. Bitte prüfe es noch einmal.');
      await t('update produkt set freigegeben_am = case when $2 then now() end where id = $1', [id, an]);
    });
    await protokoll(ctx, (an ? 'Produkt freigegeben: ' : 'Freigabe zurückgezogen: ') + p.name, q, p.partner_id);
    ctx.melden(an ? 'Das Produkt ist freigegeben.' : 'Die Freigabe ist zurückgezogen.');
    return ctx.weiter('/produkte/' + id);
  }],
  ['POST', '/produkte/:id/nachweis', 'nutzer', async (ctx, id) => {
    const p = await laden(ctx, id), datei = ctx.daten.get('datei'), art = ARTEN.includes(ctx.f('art')) ? ctx.f('art') : 'Sonstiges';
    if (!datei || typeof datei === 'string' || !datei.size) throw new Eingabefehler('Bitte eine Datei auswählen.');
    if (datei.size > 4_000_000) throw new Eingabefehler('Die Datei ist zu groß. Erlaubt sind 4 MB.');
    const inhalt = Buffer.from(await datei.arrayBuffer()), mime = typ(inhalt);
    if (!mime) throw new Eingabefehler('Bitte eine PDF-, JPG-, PNG- oder WebP-Datei hochladen.');
    const [{ n }] = await q('select count(*) n from nachweis where partner_id = $1', [p.partner_id]);
    if (n >= 100) throw new Eingabefehler('Es sind höchstens 100 Dateien möglich. Bitte lösche zuerst alte Dateien.');
    const name = datei.name.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-100) || 'datei';
    await q('insert into nachweis (partner_id, produkt_id, art, dateiname, mime, groesse, inhalt) values ($1,$2,$3,$4,$5,$6,$7)', [p.partner_id, id, art, name, mime, inhalt.length, inhalt]);
    await protokoll(ctx, `Nachweis hochgeladen: ${art} (${p.name})`, q, p.partner_id);
    ctx.melden('Die Datei ist hochgeladen.');
    return ctx.weiter('/produkte/' + id);
  }],
  ['GET', '/nachweise/:id', 'nutzer', async (ctx, id) => {
    const [n] = await q('select * from nachweis where id = $1 and ($2::bigint is null or partner_id = $2)', [id, ctx.partnerId]);
    if (!n) throw new NichtGefunden();
    return { datei: n.inhalt, kopf: { 'Content-Type': n.mime, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n.dateiname)}` } };
  }],
  ['POST', '/nachweise/:id/loeschen', 'nutzer', async (ctx, id) => {
    const [n] = await q('delete from nachweis where id = $1 and ($2::bigint is null or partner_id = $2) returning produkt_id, partner_id, art, dateiname', [id, ctx.partnerId]);
    if (!n) throw new NichtGefunden();
    await protokoll(ctx, `Nachweis gelöscht: ${n.art} (${n.dateiname})`, q, n.partner_id);
    const weg = !ctx.admin && (await q('update produkt set freigegeben_am = null where id = $1 and freigegeben_am is not null returning id', [n.produkt_id])).length;
    ctx.melden(weg ? 'Die Datei ist gelöscht. Das Produkt braucht jetzt eine neue Freigabe.' : 'Die Datei ist gelöscht.');
    return ctx.weiter('/produkte/' + n.produkt_id);
  }],
];
