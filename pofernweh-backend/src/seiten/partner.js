import { q, tx } from '../db.js';
import { html, euro, betrag, cent, ganz, prozent, zeit, istEmail, webadresse, Eingabefehler, NichtGefunden } from '../html.js';
import { feld, wahl, leer, tabelle, hinweis } from '../layout.js';
import { LAENDER } from '../abrechnung.js';
import { vormerken, senden, mailAktiv } from '../mail.js';
import { zugangslink } from './zugang.js';
import { protokoll } from './verwaltung.js';

export const PSTATUS = { vorbereitung: 'In Vorbereitung', aktiv: 'Aktiv', gesperrt: 'Gesperrt' };
// Angaben, ohne die ein Händler nicht verkaufen darf (Anlage 2 des Händlervertrags).
const pflicht = [['strasse', 'Straße'], ['plz', 'PLZ'], ['ort', 'Ort'], ['vertreter', 'Vertreter'], ['ust_id', 'Umsatzsteuer-ID'], ['kunden_email', 'E-Mail für Kunden'], ['kunden_telefon', 'Telefon für Kunden'], ['intern_email', 'E-Mail für PoFernweh'], ['zahlungsarten', 'Zahlungsarten'], ['lucid', 'LUCID-Nummer'], ['agb_url', 'Link zu den AGB'], ['widerruf_url', 'Link zur Widerrufsbelehrung'], ['datenschutz_url', 'Link zum Datenschutz']];
export const fehltFuerAktiv = p => pflicht.filter(([f]) => !p[f]).map(([, n]) => n);

const felder = ['firma', 'strasse', 'plz', 'ort', 'land', 'vertreter', 'register', 'ust_id', 'steuernummer', 'kunden_email', 'kunden_telefon', 'intern_email', 'intern_telefon', 'ruecksende_anschrift', 'zahlungsarten', 'weee', 'batterie', 'lucid', 'agb_url', 'widerruf_url', 'datenschutz_url'];
const stammdaten = p => html`<fieldset><legend>Unternehmen</legend>${feld('firma', 'Firma mit Rechtsform', p.firma, { pflicht: true })}${feld('vertreter', 'Vertretungsberechtigte Person', p.vertreter)}${feld('strasse', 'Straße und Hausnummer', p.strasse)}${feld('plz', 'PLZ', p.plz, { max: 12 })}${feld('ort', 'Ort', p.ort)}${wahl('land', 'Land', Object.entries(LAENDER), p.land || 'DE')}${feld('register', 'Registergericht und Nummer', p.register)}${feld('ust_id', 'Umsatzsteuer-ID', p.ust_id, { max: 20 })}${feld('steuernummer', 'Steuernummer', p.steuernummer)}</fieldset>
<fieldset><legend>Kontakt und Abwicklung</legend>${feld('kunden_email', 'E-Mail für Kunden', p.kunden_email, { art: 'email' })}${feld('kunden_telefon', 'Telefon für Kunden', p.kunden_telefon)}${feld('intern_email', 'E-Mail für PoFernweh', p.intern_email, { art: 'email', hilfe: 'Hierhin gehen neue Bestellungen und Rechnungen.' })}${feld('intern_telefon', 'Telefon für PoFernweh', p.intern_telefon)}${feld('zahlungsarten', 'Zahlungsarten', p.zahlungsarten, { hilfe: 'Zum Beispiel: Rechnung, Überweisung, PayPal' })}${feld('ruecksende_anschrift', 'Rücksendeanschrift, wenn abweichend', p.ruecksende_anschrift)}</fieldset>
<fieldset><legend>Registrierungen</legend>${feld('lucid', 'LUCID-Nummer (Verpackungen)', p.lucid)}${feld('weee', 'WEEE-Nummer (Elektrogeräte)', p.weee)}${feld('batterie', 'Registrierungsnummer Batterien', p.batterie)}</fieldset>
<fieldset><legend>Deine Rechtstexte im Netz</legend>${feld('agb_url', 'AGB', p.agb_url, { art: 'url' })}${feld('widerruf_url', 'Widerrufsbelehrung mit Formular', p.widerruf_url, { art: 'url' })}${feld('datenschutz_url', 'Datenschutzhinweise', p.datenschutz_url, { art: 'url' })}</fieldset>`;
function stammLesen(ctx) {
  const p = Object.fromEntries(felder.map(f => [f, ctx.f(f).slice(0, 300)]));
  if (!p.firma) throw new Eingabefehler('Bitte die Firma eintragen.');
  if (!Object.hasOwn(LAENDER, p.land)) throw new Eingabefehler('PoFernweh nimmt nur Händler mit Sitz in der EU auf.');
  for (const [f, n] of [['kunden_email', 'E-Mail für Kunden'], ['intern_email', 'E-Mail für PoFernweh']]) if (p[f] && !istEmail(p[f])) throw new Eingabefehler(n + ': Diese Adresse sieht nicht richtig aus.');
  for (const [f, n] of [['agb_url', 'AGB'], ['widerruf_url', 'Widerrufsbelehrung'], ['datenschutz_url', 'Datenschutzhinweise']]) p[f] = webadresse(p[f], n);
  return p;
}
const bp = (text, name) => { const c = cent(text.replace('%', ''), name); if (c > 5000) throw new Eingabefehler(name + ': höchstens 50 %.'); return c; };
const kondFelder = p => html`<fieldset><legend>Provision</legend>${feld('provision', 'Satz in %', p.provision ?? betrag(p.provision_bp), { zahl: 'decimal', pflicht: true })}${feld('mindest', 'Mindestens je Bestellung in €', p.mindest ?? betrag(p.mindest_cent), { zahl: 'decimal', pflicht: true })}${feld('start', 'Startsatz in %', p.start ?? betrag(p.start_bp), { zahl: 'decimal', pflicht: true })}${feld('start_monate', 'Startsatz gilt so viele Monate', p.start_monate, { zahl: 'numeric', pflicht: true, hilfe: 'Gezählt ab dem ersten bezahlten Verkauf.' })}</fieldset>`;
const kondLesen = ctx => ({ provision_bp: bp(ctx.f('provision'), 'Satz'), mindest_cent: cent(ctx.f('mindest'), 'Mindestprovision'), start_bp: bp(ctx.f('start'), 'Startsatz'), start_monate: ganz(ctx.f('start_monate'), 'Monate', 0, 24) });
const speichern = (dbq, id, p) => { const k = Object.keys(p); return dbq(`update partner set ${k.map((f, i) => `${f} = $${i + 2}`).join(', ')} where id = $1`, [id, ...k.map(f => p[f])]); };
const eingaben = ctx => Object.fromEntries(felder.map(f => [f, ctx.f(f)]));
const abfangen = async (arbeit, zeigen) => { try { return await arbeit(); } catch (e) { if (e instanceof Eingabefehler) return zeigen(e.message); throw e; } };
const laden = async id => { const [p] = await q('select * from partner where id = $1', [id]); if (!p) throw new NichtGefunden(); return p; };
async function vollstaendigBleiben(alt, neu) {
  const fehlt = alt.status === 'aktiv' ? fehltFuerAktiv(neu) : [];
  if (fehlt.length) throw new Eingabefehler('Solange das Angebot aktiv ist, dürfen diese Angaben nicht fehlen: ' + fehlt.join(', ') + '.');
  if ((!neu.weee || !neu.batterie) && (await q('select 1 from produkt where partner_id = $1 and akku and freigegeben_am is not null limit 1', [alt.id])).length) throw new Eingabefehler('Für freigegebene Produkte mit Akku müssen WEEE-Nummer und Batterie-Registrierung eingetragen bleiben.');
}

const neuForm = (ctx, p, fehler) => ctx.seite('Neuer Partner', html`${hinweis(fehler)}<form method="post" action="/partner/neu" class="karte felder">${stammdaten(p)}<button class="knopf">Partner anlegen</button></form><p class="klein">Pflicht ist erst einmal nur die Firma. Den Rest kann der Partner nach dem ersten Login selbst eintragen.</p>`, fehler ? 422 : 200);
const firmaForm = (ctx, p, fehler) => ctx.seite('Dein Unternehmen', html`${hinweis(fehler)}<section class="karte"><p>Status: <b>${PSTATUS[p.status]}</b>${p.status === 'gesperrt' && html` – ${p.sperrgrund}`}</p><p>Provision: ${prozent(p.provision_bp)} vom Netto-Warenwert, mindestens ${euro(p.mindest_cent)}.${p.start_monate > 0 && ` In den ersten ${p.start_monate} Monaten ab deinem ersten Verkauf ${prozent(p.start_bp)}.`}</p>${fehltFuerAktiv(p).length > 0 && html`<p>Es fehlt noch: ${fehltFuerAktiv(p).join(', ')}.</p>`}</section><form method="post" class="karte felder">${stammdaten(p)}<button class="knopf">Speichern</button></form>`, fehler ? 422 : 200);

async function partnerSeite(ctx, id, fehler, werte, link) {
  const p = await laden(id), fehlt = fehltFuerAktiv(p);
  const [nutzer, produkte, [z]] = await Promise.all([q('select * from nutzer where partner_id = $1 order by id', [id]), q('select id, name, preis_cent, freigegeben_am, sichtbar from produkt where partner_id = $1 order by name', [id]),
    q('select count(*) anzahl, coalesce(sum(netto_cent),0)::bigint netto, coalesce(sum(provision_cent),0)::bigint provision from bestellwert where partner_id = $1', [id])]);
  const v = { ...p, ...werte };
  return ctx.seite(p.firma, html`${hinweis(fehler)}
${link && html`<section class="karte link-karte"><h2>Zugangslink für ${link.name}</h2><p>Der Link gilt drei Tage und nur einmal. Er wird nur jetzt angezeigt. ${link.gesendet ? 'Er ging auch per E-Mail raus.' : 'Schicke ihn der Person direkt.'}</p><input class="kopieren" readonly aria-label="Zugangslink" value="${link.url}"></section>`}
<div class="zwei"><section class="karte"><h2>Status: ${PSTATUS[p.status]}</h2>${fehlt.length ? html`<p>Vor dem Start fehlt noch: ${fehlt.join(', ')}.</p>` : html`<p>Alle Angaben sind da.</p>`}${p.sperrgrund && p.status === 'gesperrt' && html`<p>Grund: ${p.sperrgrund}</p>`}
${p.status !== 'aktiv' ? html`<form method="post" action="/partner/${id}/status"><input type="hidden" name="status" value="aktiv"><button class="knopf" ${fehlt.length ? html`disabled` : ''}>Aktiv schalten</button></form>` : html`<form method="post" action="/partner/${id}/status" class="stapel" data-frage="Partner sperren? Seine Produkte lassen sich dann nicht mehr bestellen."><input type="hidden" name="status" value="gesperrt">${feld('grund', 'Grund, den der Partner sieht', '', { pflicht: true })}<button class="knopf zweit">Sperren</button></form>`}</section>
<section class="karte"><h2>Seit Beginn</h2><dl><dt>Bestellungen</dt><dd>${z.anzahl}</dd><dt>Netto-Umsatz</dt><dd>${euro(z.netto)}</dd><dt>Provision</dt><dd>${euro(z.provision)}</dd></dl><p><a href="/rechnungen?partner=${id}">Rechnungen</a></p></section></div>
<section class="karte"><h2>Logins</h2>${nutzer.length ? tabelle([['Name', n => n.name], ['E-Mail', n => n.email], ['Letzte Anmeldung', n => n.letzter_login ? zeit(n.letzter_login) : 'noch nie'], ['Zugang', n => n.aktiv ? 'offen' : 'gesperrt'], ['', n => html`<form method="post" action="/partner/${id}/login/${n.id}" data-frage="Bist du sicher?"><button class="link" name="was" value="link">Neuer Zugangslink</button> <button class="link" name="was" value="${n.aktiv ? 'sperren' : 'oeffnen'}">${n.aktiv ? 'Sperren' : 'Wieder öffnen'}</button></form>`]], nutzer) : leer('Noch kein Login.')}
<h3>Login anlegen</h3><form method="post" action="/partner/${id}/login" class="filter">${feld('name', 'Name', '', { pflicht: true })}${feld('email', 'E-Mail', '', { art: 'email', pflicht: true })}<button class="knopf zweit">Login anlegen</button></form></section>
<section class="karte"><h2>Produkte</h2>${produkte.length ? tabelle([['Produkt', r => html`<a href="/produkte/${r.id}">${r.name}</a>`], ['Preis', r => euro(r.preis_cent), 'r'], ['Freigabe', r => r.freigegeben_am ? 'freigegeben' : 'offen']], produkte) : leer('Noch keine Produkte.')}<p><a href="/produkte/neu?partner=${id}">Produkt anlegen</a></p></section>
<form method="post" action="/partner/${id}" class="karte felder"><h2>Stammdaten und Provision</h2>${stammdaten(v)}${kondFelder(v)}<button class="knopf">Speichern</button><p class="klein">Ein neuer Satz gilt nur für Bestellungen, die ab jetzt bezahlt werden.</p></form>`, fehler ? 422 : 200);
}
async function einladen(ctx, dbq, n, firma) {
  const url = await zugangslink(dbq, n.id, ctx.basis);
  const mail = mailAktiv() ? await vormerken(dbq, n.email, 'Dein Zugang zum Partnerbereich von PoFernweh', `Hallo ${n.name},\n\nhier legst du dein Passwort für den Partnerbereich von ${firma} fest:\n${url}\n\nDer Link gilt drei Tage und nur einmal.\n\nPoFernweh`) : null;
  return { url, name: n.name, mail };
}
async function versenden(link) {
  if (!link.mail) return link;
  await senden([link.mail]);
  const [m] = await q('select gesendet_am from mail where id = $1', [link.mail]);
  // Die Nachricht enthält einen Zugang und bleibt deshalb nicht gespeichert.
  await q('delete from mail where id = $1', [link.mail]);
  return { ...link, gesendet: !!m.gesendet_am };
}

export default [
  ['GET', '/partner', 'admin', async ctx => {
    const z = await q(`select p.*, count(b.id) anzahl, coalesce(sum(b.netto_cent),0)::bigint netto, coalesce(sum(b.provision_cent),0)::bigint provision from partner p left join bestellwert b on b.partner_id = p.id group by p.id order by p.firma`);
    return ctx.seite('Partner', html`<p><a class="knopf" href="/partner/neu">Partner anlegen</a></p>${z.length ? tabelle([['Firma', p => html`<a href="/partner/${p.id}">${p.firma}</a>`], ['Status', p => PSTATUS[p.status]], ['Satz', p => prozent(p.provision_bp), 'r'], ['Bestellungen', p => p.anzahl, 'r'], ['Netto-Umsatz', p => euro(p.netto), 'r'], ['Provision', p => euro(p.provision), 'r']], z) : leer('Noch kein Partner.')}`);
  }],
  ['GET', '/partner/neu', 'admin', ctx => neuForm(ctx, {})],
  ['POST', '/partner/neu', 'admin', ctx => abfangen(async () => {
    const p = stammLesen(ctx), k = Object.keys(p);
    const [{ id }] = await q(`insert into partner (${k.join(', ')}) values (${k.map((_, i) => '$' + (i + 1)).join(', ')}) returning id`, k.map(f => p[f]));
    await protokoll(ctx, 'Partner angelegt: ' + p.firma, q, id);
    ctx.melden('Partner angelegt. Als Nächstes brauchst du einen Login für ihn.');
    return ctx.weiter('/partner/' + id);
  }, f => neuForm(ctx, eingaben(ctx), f))],
  ['GET', '/partner/:id', 'admin', (ctx, id) => partnerSeite(ctx, id)],
  ['POST', '/partner/:id', 'admin', (ctx, id) => abfangen(async () => {
    const alt = await laden(id), k = kondLesen(ctx), neu = { ...stammLesen(ctx), ...k };
    await vollstaendigBleiben(alt, neu);
    await speichern(q, id, neu);
    const geaendert = Object.keys(neu).filter(f => String(alt[f]) !== String(neu[f]));
    if (geaendert.length) await protokoll(ctx, `Partner geändert (${geaendert.join(', ')})` + (geaendert.some(f => f in k) ? `; Provision jetzt ${prozent(k.provision_bp)}, mindestens ${euro(k.mindest_cent)}` : ''), q, id);
    ctx.melden('Gespeichert.');
    return ctx.weiter('/partner/' + id);
  }, f => partnerSeite(ctx, id, f, { ...eingaben(ctx), ...Object.fromEntries(['provision', 'mindest', 'start', 'start_monate'].map(k => [k, ctx.f(k)])) }))],
  ['POST', '/partner/:id/status', 'admin', async (ctx, id) => {
    const p = await laden(id), neu = ctx.f('status');
    if (!['aktiv', 'gesperrt'].includes(neu)) throw new Eingabefehler('Unbekannter Status.');
    if (neu === 'aktiv' && fehltFuerAktiv(p).length) throw new Eingabefehler('Es fehlen noch Angaben: ' + fehltFuerAktiv(p).join(', ') + '.');
    if (neu === 'gesperrt' && !ctx.f('grund')) throw new Eingabefehler('Bitte einen Grund angeben.');
    await q('update partner set status = $2, sperrgrund = $3 where id = $1', [id, neu, neu === 'gesperrt' ? ctx.f('grund').slice(0, 300) : '']);
    await protokoll(ctx, 'Partner ' + PSTATUS[neu].toLowerCase() + (neu === 'gesperrt' ? ': ' + ctx.f('grund').slice(0, 300) : ''), q, id);
    ctx.melden('Status geändert: ' + PSTATUS[neu]);
    return ctx.weiter('/partner/' + id);
  }],
  // Der Zugangslink erscheint direkt nach dem Absenden. Neu laden führt zurück zur Partnerseite.
  ['GET', '/partner/:id/login', 'admin', (ctx, id) => ctx.weiter('/partner/' + id)],
  ['GET', '/partner/:id/login/:id', 'admin', (ctx, id) => ctx.weiter('/partner/' + id)],
  ['POST', '/partner/:id/login', 'admin', async (ctx, id) => {
    const p = await laden(id), email = ctx.f('email').toLowerCase(), name = ctx.f('name').slice(0, 100);
    if (!name || !istEmail(email)) throw new Eingabefehler('Bitte Name und eine gültige E-Mail eintragen.');
    const link = await tx(async t => {
      const [n] = await t("insert into nutzer (email, name, rolle, partner_id) values ($1,$2,'partner',$3) on conflict (email) do nothing returning id, email, name", [email, name, id]);
      if (!n) throw new Eingabefehler('Für diese E-Mail gibt es schon einen Login.');
      await protokoll(ctx, 'Login angelegt: ' + email, t, id);
      return einladen(ctx, t, n, p.firma);
    });
    return partnerSeite(ctx, id, '', {}, await versenden(link));
  }],
  ['POST', '/partner/:id/login/:id', 'admin', async (ctx, id, nutzerId) => {
    const p = await laden(id), was = ctx.f('was');
    const [n] = await q('select id, email, name from nutzer where id = $1 and partner_id = $2', [nutzerId, id]);
    if (!n) throw new NichtGefunden();
    if (was === 'link') {
      const link = await tx(async t => {
        await t('update nutzer set passwort = null, totp = null, totp_aktiv = false, totp_schritt = 0 where id = $1', [n.id]);
        await t('delete from sitzung where nutzer_id = $1', [n.id]);
        await protokoll(ctx, 'Neuer Zugangslink für ' + n.email, t, id);
        return einladen(ctx, t, n, p.firma);
      });
      return partnerSeite(ctx, id, '', {}, await versenden(link));
    }
    if (!['sperren', 'oeffnen'].includes(was)) throw new Eingabefehler('Unbekannte Aktion.');
    await tx(async t => {
      await t('update nutzer set aktiv = $2 where id = $1', [n.id, was === 'oeffnen']);
      await t('delete from sitzung where nutzer_id = $1', [n.id]);
      await protokoll(ctx, `Login ${was === 'oeffnen' ? 'geöffnet' : 'gesperrt'}: ${n.email}`, t, id);
    });
    ctx.melden(was === 'oeffnen' ? 'Der Login ist wieder offen.' : 'Der Login ist gesperrt.');
    return ctx.weiter('/partner/' + id);
  }],
  ['GET', '/unternehmen', 'partner', async ctx => firmaForm(ctx, await laden(ctx.partnerId))],
  ['POST', '/unternehmen', 'partner', ctx => abfangen(async () => {
    const alt = await laden(ctx.partnerId), neu = stammLesen(ctx);
    await vollstaendigBleiben(alt, neu);
    await speichern(q, ctx.partnerId, neu);
    const geaendert = felder.filter(f => alt[f] !== neu[f]);
    if (geaendert.length) await protokoll(ctx, `Partner geändert (${geaendert.join(', ')})`, q, ctx.partnerId);
    ctx.melden('Gespeichert.');
    return ctx.weiter('/unternehmen');
  }, async f => firmaForm(ctx, { ...await laden(ctx.partnerId), ...eingaben(ctx) }, f))],
];
