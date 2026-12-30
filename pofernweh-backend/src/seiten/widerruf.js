// Widerrufsfunktion nach § 356a BGB: Formular, Knopf „Widerruf bestätigen“, sofort eine Eingangsbestätigung per E-Mail.
import crypto from 'node:crypto';
import { q, tx } from '../db.js';
import { html, istEmail, zeit, Eingabefehler, NichtGefunden } from '../html.js';
import { einfach, feld, hinweis, leer, tabelle, seitenzahl, blaettern, PRO_SEITE } from '../layout.js';
import { stempel, zuViele } from '../sicherheit.js';
import { vormerken, senden } from '../mail.js';
import { protokoll } from './verwaltung.js';

const formularSeite = (ctx, fehler) => {
  const v = ctx.f || (() => '');
  return { status: fehler ? 422 : 200, html: einfach('Vertrag widerrufen', html`${hinweis(fehler)}
<p>Hier widerrufst du einen Kauf, den du über PoFernweh abgeschlossen hast. Einen Grund brauchst du nicht. Der Widerruf geht sofort an den Händler, und du bekommst eine Bestätigung per E-Mail.</p>
<form method="post" action="/widerruf" class="felder"><input type="hidden" name="formular" value="${v('formular') || crypto.randomUUID()}">
<div class="falle" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
${feld('name', 'Vor- und Nachname', v('name'), { pflicht: true, auto: 'name', max: 120 })}
${feld('nummer', 'Bestellnummer', v('nummer') || ctx.url.searchParams.get('nummer')?.slice(0, 40), { pflicht: true, max: 40, hilfe: 'Sie steht in deiner Bestellbestätigung und beginnt mit B-.' })}
${feld('email', 'E-Mail für die Bestätigung', v('email'), { art: 'email', pflicht: true, auto: 'email', max: 200, hilfe: 'Am besten die Adresse, mit der du bestellt hast.' })}
${feld('umfang', 'Nur einen Teil widerrufen? (freiwillig)', v('umfang'), { max: 200, hilfe: 'Leer lassen, wenn du die ganze Bestellung widerrufst.' })}
<button class="knopf gross">Widerruf bestätigen</button></form>`) };
};
const fertig = id => `/widerrufen/${id}_${stempel('widerruf', String(id))}`;

export default [
  ['GET', '/widerruf', 'alle', async ctx => formularSeite(ctx)],
  ['POST', '/widerruf', 'alle', async ctx => {
    try {
      const formular = ctx.f('formular');
      if (!/^[0-9a-f-]{36}$/.test(formular) || ctx.f('website')) throw new Eingabefehler('Bitte sende das Formular noch einmal ab.');
      const [schon] = await q('select id from widerruf where formular = $1', [formular]);
      if (schon) return ctx.weiter(fertig(schon.id));
      const name = ctx.f('name').slice(0, 120), nummer = ctx.f('nummer').toUpperCase().replace(/\s/g, '').slice(0, 40), email = ctx.f('email').toLowerCase(), umfang = ctx.f('umfang').slice(0, 200);
      if (!name || !nummer) throw new Eingabefehler('Bitte Name und Bestellnummer eintragen.');
      if (!istEmail(email)) throw new Eingabefehler('Bitte eine gültige E-Mail eintragen.');
      if (await zuViele('widerruf:' + ctx.ip, 10, 60)) throw new Eingabefehler('Von deinem Anschluss kamen gerade sehr viele Anfragen. Bitte warte eine Stunde oder schreib dem Händler direkt.');
      const { id, mails } = await tx(async t => {
        await t("delete from widerruf where bestellung_id is null and eingang_am < date_trunc('year', now()) - interval '3 years'");
        // Zugeordnet wird nur, wenn Nummer und E-Mail zusammenpassen. Sonst sieht PoFernweh den Widerruf und ordnet ihn zu.
        const [b] = await t('select b.id, b.nummer, p.firma, p.intern_email, p.kunden_email from bestellung b join partner p on p.id = b.partner_id where b.nummer = $1 and b.kunde_email = $2', [nummer, email]);
        const [w] = await t('insert into widerruf (formular, bestellung_id, nummer, name, email, umfang) values ($1,$2,$3,$4,$5,$6) on conflict (formular) do nothing returning id, eingang_am', [formular, b?.id ?? null, nummer, name, email, umfang]);
        if (!w) return { id: (await t('select id from widerruf where formular = $1', [formular]))[0].id, mails: [] };
        if (b) await t("insert into ereignis (bestellung_id, art, text) values ($1, 'widerruf_eingang', 'Widerruf vom Kunden eingegangen')", [b.id]);
        const [e] = await t('select email from einstellung');
        const inhalt = `Bestellnummer: ${nummer}\nName: ${name}\nE-Mail: ${email}\nUmfang: ${umfang || 'ganze Bestellung'}\nEingegangen am: ${zeit(w.eingang_am)} Uhr`;
        return { id: w.id, mails: [
          await vormerken(t, email, `Dein Widerruf zu ${nummer} ist eingegangen`, `Hallo ${name},\n\ndein Widerruf ist bei uns eingegangen. ${b ? 'Wir haben ihn an den Händler weitergeleitet: ' + b.firma + '.' : 'Wir ordnen ihn deiner Bestellung zu und leiten ihn an den Händler weiter.'}\n\nDeine Erklärung: Hiermit widerrufe ich den Vertrag.\n${inhalt}\n\nWie es mit Rücksendung und Erstattung weitergeht, sagt dir der Händler. Bitte bewahre diese E-Mail auf.\n\nPoFernweh`, b?.id ?? null),
          b && await vormerken(t, b.intern_email || b.kunden_email, `Widerruf zu Bestellung ${b.nummer}`, `Hallo,\n\nein Kunde hat über PoFernweh widerrufen. Bitte melde dich bei ihm und erstatte fristgerecht.\n\n${inhalt}\n\nBestellung ansehen:\n${ctx.basis}/bestellungen/${b.id}\n\nPoFernweh`, b.id),
          !b && await vormerken(t, e.email, `Widerruf ohne passende Bestellung: ${nummer}`, `Dieser Widerruf passt zu keiner Bestellung mit dieser E-Mail. Bitte zuordnen und an den Händler weitergeben.\n\n${inhalt}\n\n${ctx.basis}/widerrufe\n`),
        ] };
      });
      await senden(mails);
      return ctx.weiter(fertig(id));
    } catch (e) {
      if (!(e instanceof Eingabefehler)) throw e;
      return formularSeite(ctx, e.message);
    }
  }],
  ['GET', '/widerrufen/:wort', 'alle', async (ctx, wort) => {
    const [, id, zeichen] = /^(\d{1,15})_(.+)$/.exec(String(wort)) || [];
    if (!id || stempel('widerruf', id) !== zeichen) throw new NichtGefunden();
    const [w] = await q('select * from widerruf where id = $1', [id]);
    if (!w) throw new NichtGefunden();
    return { html: einfach('Dein Widerruf ist eingegangen', html`<p>Eingegangen am <b>${zeit(w.eingang_am)} Uhr</b>. Die Bestätigung geht an ${w.email}.</p><p>Bestellnummer: ${w.nummer}<br>Name: ${w.name}<br>Umfang: ${w.umfang || 'ganze Bestellung'}</p><p>Der Händler meldet sich bei dir wegen Rücksendung und Erstattung.</p>`) };
  }],
  ['GET', '/widerrufe', 'nutzer', async ctx => {
    const s = seitenzahl(ctx);
    const z = await q(`select w.*, b.partner_id, b.status from widerruf w left join bestellung b on b.id = w.bestellung_id where ($1::bigint is null or b.partner_id = $1) order by w.id desc limit ${PRO_SEITE + 1} offset ${(s - 1) * PRO_SEITE}`, [ctx.partnerId]);
    return ctx.seite('Widerrufe', html`<p>${ctx.admin ? 'Widerrufe, die Kunden über PoFernweh erklärt haben. Ohne passende Bestellung musst du sie selbst dem Händler weitergeben.' : 'Diese Kunden haben über PoFernweh widerrufen. Trag den Widerruf bei der Bestellung ein, sobald du ihn bearbeitest.'}</p>
${z.length ? tabelle([['Eingang', w => zeit(w.eingang_am)], ['Bestellung', w => w.bestellung_id ? html`<a href="/bestellungen/${w.bestellung_id}">${w.nummer}</a>` : html`${w.nummer} <b>nicht gefunden</b>`], ['Name', w => w.name], ['E-Mail', w => w.email], ['Umfang', w => w.umfang || 'ganze Bestellung'],
    ['Stand', w => w.erledigt_am ? 'Erledigt' : html`<form method="post" action="/widerrufe/${w.id}/erledigt"><button class="knopf zweit">Als erledigt markieren</button></form>`]], z.slice(0, PRO_SEITE)) : leer('Noch keine Widerrufe.')}${blaettern(ctx, z.length > PRO_SEITE)}`);
  }],
  ['POST', '/widerrufe/:id/erledigt', 'nutzer', async (ctx, id) => {
    const [w] = await q('update widerruf w set erledigt_am = now() where id = $1 and erledigt_am is null and ($2::bigint is null or exists (select 1 from bestellung b where b.id = w.bestellung_id and b.partner_id = $2)) returning nummer', [id, ctx.partnerId]);
    if (!w) throw new NichtGefunden();
    await protokoll(ctx, 'Widerruf erledigt: ' + w.nummer);
    ctx.melden('Der Widerruf ist als erledigt markiert.');
    return ctx.weiter('/widerrufe');
  }],
];
