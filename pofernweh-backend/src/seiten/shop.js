// Öffentliche Bestellseite. Verkäufer ist immer der Partner, PoFernweh vermittelt und nimmt kein Geld an.
import crypto from 'node:crypto';
import { q, tx } from '../db.js';
import { html, euro, ganz, istEmail, Eingabefehler, NichtGefunden } from '../html.js';
import { einfach, feld, haken, hinweis, wahl } from '../layout.js';
import { stempel, zuViele } from '../sicherheit.js';
import { vormerken, senden } from '../mail.js';

const LIEFERLAND = 'DE';
const laden = async (kennung, dbq = q, sperre = '') => (await dbq(`select r.*, to_jsonb(p) partner, e.bestellungen_offen, e.nutzungsbedingungen_url, e.datenschutz_url nutzung_datenschutz, e.impressum_url from produkt r join partner p on p.id = r.partner_id cross join einstellung e where r.kennung = $1 ${sperre}`, [kennung]))[0];
const bestellbar = p => p.bestellungen_offen && p.partner.status === 'aktiv' && p.sichtbar && p.freigegeben_am && p.bestand > 0;
const link = (url, text) => url ? html`<a href="${url}" target="_blank" rel="noopener">${text}</a>` : html`${text}`;
const verkaeufer = p => html`${p.firma}, vertreten durch ${p.vertreter}<br>${p.strasse}, ${p.plz} ${p.ort}<br>${p.kunden_email} · ${p.kunden_telefon}${p.register && html`<br>${p.register}`}<br>USt-IdNr. ${p.ust_id}`;

function bestellSeite(ctx, p, fehler, vorschau) {
  const v = ctx.f || (() => ''), a = p.partner, formular = v('formular') || crypto.randomUUID(), hoechstens = Math.max(1, Math.min(10, p.bestand)), menge = Math.min(hoechstens, Math.max(1, parseInt(v('menge') || ctx.url.searchParams.get('menge'), 10) || 1));
  return { status: fehler ? 422 : 200, html: einfach(p.name + ' bestellen', html`${vorschau && hinweis('Vorschau: Bestellungen sind für dieses Produkt gerade geschlossen. Nur du siehst diese Seite.')}${hinweis(fehler)}
<form method="post" action="/bestellen/${p.kennung}" class="felder bestellung" data-preis="${p.preis_cent}" data-versand="${p.versand_cent}"><input type="hidden" name="formular" value="${formular}"><input type="hidden" name="preis" value="${p.preis_cent}-${p.versand_cent}">
<div class="falle" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
<section class="karte"><h2>Dein Produkt</h2><p>${p.beschreibung}</p>${wahl('menge', 'Menge', Array.from({ length: hoechstens }, (_, i) => [i + 1, i + 1]), menge)}<p class="klein">Einzelpreis ${euro(p.preis_cent)} inkl. MwSt. Lieferzeit: ${p.lieferzeit}. Lieferung nach Deutschland.</p></section>
<section class="karte" id="verkaeufer"><h2>Verkäufer</h2><p>${verkaeufer(a)}</p><p>Den Kaufvertrag schließt du mit diesem Händler. PoFernweh leitet deine Bestellung mit deinen Daten an ihn weiter und ist nicht dein Vertragspartner. Der Händler hat erklärt, gewerblich zu handeln. Das Widerrufsrecht und die anderen Rechte für Verbraucher gelten.</p></section>
<fieldset class="karte"><legend>Deine Daten</legend>${feld('name', 'Vor- und Nachname', v('name'), { pflicht: true, auto: 'name', max: 120 })}${feld('email', 'E-Mail', v('email'), { art: 'email', pflicht: true, auto: 'email', max: 200 })}${feld('strasse', 'Straße und Hausnummer', v('strasse'), { pflicht: true, auto: 'street-address', max: 200 })}${feld('plz', 'PLZ', v('plz'), { pflicht: true, auto: 'postal-code', zahl: 'numeric', max: 5 })}${feld('ort', 'Ort', v('ort'), { pflicht: true, auto: 'address-level2', max: 120 })}${feld('telefon', 'Telefon (freiwillig)', v('telefon'), { auto: 'tel', max: 50 })}${feld('notiz', 'Nachricht an den Händler (freiwillig)', v('notiz'), { mehr: 2, breit: true, max: 1000 })}</fieldset>
<section class="karte"><h2>Produktsicherheit</h2><p><b>Hersteller:</b> ${p.hersteller}<br><b>Verantwortlich in der EU:</b> ${p.eu_verantwortlich}</p><p>${p.sicherheit}</p></section>
<section class="karte"><h2>Prüfen und bestellen</h2><p><b>Zahlung:</b> ${a.zahlungsarten}. Der Händler schickt dir nach der Annahme die Zahlungsinformationen. Hier zahlst du nichts.</p>
<p>Es gelten die ${link(a.agb_url, 'AGB des Händlers')}. Hier findest du die ${link(a.widerruf_url, 'Widerrufsbelehrung')} und die ${link(a.datenschutz_url, 'Datenschutzhinweise des Händlers')}. Für die Vermittlung gelten unsere ${link(p.nutzungsbedingungen_url, 'Nutzungsbedingungen')} und ${link(p.nutzung_datenschutz, 'Datenschutzhinweise')}.</p>
${haken('agb', 'Ich stimme den AGB des Händlers und den Nutzungsbedingungen von PoFernweh zu.', v('agb') === '1', true)}
<dl class="endsumme"><dt><span data-menge>${menge}</span> × ${p.name}</dt><dd data-ware>${euro(p.preis_cent * menge)}</dd><dt>Versand</dt><dd>${euro(p.versand_cent)}</dd><dt><b>Gesamt inkl. MwSt.</b></dt><dd><b data-summe>${euro(p.preis_cent * menge + p.versand_cent)}</b></dd></dl>
<button class="knopf gross" ${vorschau ? html`disabled` : ''}>Zahlungspflichtig bestellen</button><p class="klein">Der Händler prüft deine Bestellung. Der Vertrag kommt zustande, wenn er sie annimmt.</p></section></form><p class="klein">${link(p.impressum_url, 'Impressum')} · ${link(p.nutzung_datenschutz, 'Datenschutz')} · <a href="/widerruf">Vertrag widerrufen</a></p>`, true) };
}
const zu = () => ({ html: einfach('Gerade nicht bestellbar', html`<p>Dieses Produkt lässt sich im Moment nicht bestellen. Schau gern später noch einmal vorbei.</p>`) });

export default [
  ['GET', '/bestellen/:wort', 'alle', async (ctx, kennung) => {
    const p = await laden(String(kennung));
    if (!p) throw new NichtGefunden();
    return bestellbar(p) ? bestellSeite(ctx, p) : ctx.admin ? bestellSeite(ctx, p, '', true) : zu();
  }],
  ['POST', '/bestellen/:wort', 'alle', async (ctx, kennung) => {
    const p = await laden(String(kennung));
    if (!p) throw new NichtGefunden();
    const fertig = nummer => ctx.weiter(`/bestellt/${nummer}_${stempel('bestellt', nummer)}`);
    const formular = ctx.f('formular');
    if (!bestellbar(p) && !/^[0-9a-f-]{36}$/.test(formular)) return zu();
    if (!/^[0-9a-f-]{36}$/.test(formular)) return bestellSeite({ ...ctx, f: k => k === 'formular' ? '' : ctx.f(k) }, p, 'Bitte sende das Formular noch einmal ab.');
    const [schon] = await q('select nummer from bestellung where formular = $1', [formular]);
    if (schon) return fertig(schon.nummer);
    if (!bestellbar(p) || ctx.f('website')) return zu();
    try {
      const k = { name: ctx.f('name').slice(0, 120), email: ctx.f('email').toLowerCase(), strasse: ctx.f('strasse').slice(0, 200), plz: ctx.f('plz'), ort: ctx.f('ort').slice(0, 120), telefon: ctx.f('telefon').slice(0, 50), notiz: ctx.f('notiz').slice(0, 1000) };
      if (!k.name || !k.strasse || !k.ort) throw new Eingabefehler('Bitte Name und vollständige Anschrift eintragen.');
      if (!/^\d{5}$/.test(k.plz)) throw new Eingabefehler('Bitte eine deutsche Postleitzahl mit fünf Ziffern eintragen.');
      if (!istEmail(k.email)) throw new Eingabefehler('Bitte eine gültige E-Mail eintragen.');
      if (ctx.f('agb') !== '1') throw new Eingabefehler('Bitte stimme den Bedingungen zu.');
      const menge = ganz(ctx.f('menge'), 'Menge', 1, 10);
      if (await zuViele('bestellen:' + ctx.ip, 30, 60)) throw new Eingabefehler('Von deinem Anschluss kamen gerade sehr viele Bestellungen. Bitte warte eine Stunde.');
      const { nummer, mails } = await tx(async t => {
        const r = await laden(String(kennung), t, 'for update of r');
        if (!bestellbar(r)) throw new Eingabefehler('Dieses Produkt ist gerade nicht mehr bestellbar.');
        if (ctx.f('preis') !== `${r.preis_cent}-${r.versand_cent}`) throw new Eingabefehler('Der Händler hat den Preis eben geändert. Bitte prüfe die neue Summe und bestelle noch einmal.');
        if (menge > r.bestand) throw new Eingabefehler(`Es sind nur noch ${r.bestand} Stück verfügbar.`);
        const waren = r.preis_cent * menge;
        const [b] = await t(`insert into bestellung (formular, partner_id, produkt_id, produkt_name, menge, einzel_cent, waren_cent, versand_cent, ust_prozent, kunde_schluessel, kunde_name, kunde_email, kunde_telefon, kunde_strasse, kunde_plz, kunde_ort, kunde_land, kunde_notiz)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) on conflict (formular) do nothing returning id, nummer`, [formular, r.partner_id, r.id, r.name, menge, r.preis_cent, waren, r.versand_cent, r.ust_prozent, stempel('kunde', k.email), k.name, k.email, k.telefon, k.strasse, k.plz, k.ort, LIEFERLAND, k.notiz]);
        if (!b) return { nummer: (await t('select nummer from bestellung where formular = $1', [formular]))[0].nummer, mails: [] };
        await t('update produkt set bestand = bestand - $2 where id = $1', [r.id, menge]);
        const a = r.partner, liste = `${menge} × ${r.name}: ${euro(waren)}\nVersand: ${euro(r.versand_cent)}\nGesamt inkl. MwSt.: ${euro(waren + r.versand_cent)}`;
        return { nummer: b.nummer, mails: [
          await vormerken(t, k.email, `Deine Bestellung ${b.nummer} ist eingegangen`, `Hallo ${k.name},\n\ndeine Bestellung ${b.nummer} ist eingegangen und liegt jetzt beim Händler. Er prüft sie und meldet sich bei dir mit der Bestätigung und den Zahlungsinformationen. Der Kaufvertrag kommt erst mit seiner Annahme zustande.\n\n${liste}\nLieferzeit: ${r.lieferzeit}\n\nLieferung an:\n${k.name}\n${k.strasse}\n${k.plz} ${k.ort}\n\nDein Vertragspartner:\n${a.firma}, vertreten durch ${a.vertreter}\n${a.strasse}, ${a.plz} ${a.ort}\n${a.kunden_email}, ${a.kunden_telefon}\n\nAGB: ${a.agb_url}\nWiderrufsbelehrung: ${a.widerruf_url}\nVertrag widerrufen: ${ctx.basis}/widerruf?nummer=${b.nummer}\nDatenschutz: ${a.datenschutz_url}\n\nPoFernweh`, b.id),
          await vormerken(t, a.intern_email || a.kunden_email, `Neue Bestellung ${b.nummer}`, `Hallo,\n\nes gibt eine neue Bestellung über PoFernweh:\n${liste}\n\nKundendaten ansehen und annehmen:\n${ctx.basis}/bestellungen/${b.id}\n\nPoFernweh`, b.id)] };
      });
      await senden(mails);
      return fertig(nummer);
    } catch (e) {
      if (!(e instanceof Eingabefehler)) throw e;
      const neu = await laden(String(kennung));
      return bestellbar(neu) ? bestellSeite(ctx, neu, e.message) : zu();
    }
  }],
  ['GET', '/bestellt/:wort', 'alle', async (ctx, wort) => {
    const [, nummer, zeichen] = /^(B-\d+)_(.+)$/.exec(String(wort)) || [];
    if (!nummer || stempel('bestellt', nummer) !== zeichen) throw new NichtGefunden();
    const [b] = await q('select p.firma, p.kunden_email, p.kunden_telefon from bestellung b join partner p on p.id = b.partner_id where nummer = $1', [nummer]);
    if (!b) throw new NichtGefunden();
    return { html: einfach('Danke für deine Bestellung', html`<p>Deine Bestellnummer ist <b>${nummer}</b>.</p><p>${b.firma} prüft deine Bestellung und meldet sich bei dir mit der Bestätigung und den Zahlungsinformationen. Bitte zahle erst dann.</p><p>Fragen beantwortet der Händler: ${b.kunden_email}, ${b.kunden_telefon}</p><p><a href="/widerruf?nummer=${nummer}">Vertrag widerrufen</a></p>`) };
  }],
];
