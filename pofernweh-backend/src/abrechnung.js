// Provisionsrechnung: Für jede Bestellung zählt die Differenz zwischen heutiger Provision und schon berechneter Summe.
// So erscheinen spätere Widerrufe und Erstattungen von selbst als Gutschrift auf der nächsten Rechnung.
import { tx } from './db.js';
import { Eingabefehler, NichtGefunden, heute, monatPlus, monatName, prozent } from './html.js';

export const LAENDER = { DE: 'Deutschland', AT: 'Österreich', BE: 'Belgien', BG: 'Bulgarien', HR: 'Kroatien', CY: 'Zypern', CZ: 'Tschechien', DK: 'Dänemark', EE: 'Estland', FI: 'Finnland', FR: 'Frankreich', GR: 'Griechenland', HU: 'Ungarn', IE: 'Irland', IT: 'Italien', LV: 'Lettland', LT: 'Litauen', LU: 'Luxemburg', MT: 'Malta', NL: 'Niederlande', PL: 'Polen', PT: 'Portugal', RO: 'Rumänien', SK: 'Slowakei', SI: 'Slowenien', ES: 'Spanien', SE: 'Schweden' };

export async function offenePositionen(q, partnerId, monat) {
  const zeilen = await q(`
    select b.id, b.nummer, b.produkt_name, b.menge, b.netto_cent, b.provision_bp, b.provision_cent, coalesce(p.summe, 0)::int as berechnet, coalesce(p.netto, 0)::int as netto_alt
    from bestellwert b left join (select bestellung_id, sum(betrag_cent) summe, sum(netto_cent) netto from rechnungsposition group by 1) p on p.bestellung_id = b.id
    where b.partner_id = $1 and b.provision_cent <> coalesce(p.summe, 0)
      and (coalesce(p.summe, 0) <> 0 or b.bezahlt_am < ($2::date + interval '1 month')::timestamp at time zone 'Europe/Berlin')
    order by b.id`, [partnerId, monat + '-01']);
  return zeilen.map(z => {
    const betrag = z.provision_cent - z.berechnet;
    const text = z.berechnet
      ? `${z.nummer}: Korrektur nach Widerruf, Erstattung oder Änderung`
      : `${z.nummer}: ${z.menge} × ${z.produkt_name}, ${prozent(z.provision_bp)}` + (z.provision_cent > Math.round(z.netto_cent * z.provision_bp / 10000) ? ' (Mindestprovision)' : '');
    return { bestellung_id: z.id, text, netto_cent: z.netto_cent - z.netto_alt, betrag_cent: betrag };
  });
}

export function fehltFuerRechnung(e, p) {
  const fehlt = [];
  for (const [feld, name] of [['firma', 'Firma'], ['anschrift', 'Anschrift'], ['vertreter', 'Vertreter'], ['email', 'E-Mail'], ['steuernummer', 'Steuernummer'], ['bank', 'Bankverbindung']]) if (!e[feld]) fehlt.push('PoFernweh: ' + name);
  for (const [feld, name] of [['firma', 'Firma'], ['strasse', 'Straße'], ['plz', 'PLZ'], ['ort', 'Ort'], ['ust_id', 'Umsatzsteuer-ID']]) if (!p[feld]) fehlt.push('Partner: ' + name);
  return fehlt;
}

async function nummer(q, datum) {
  const jahr = +datum.slice(0, 4);
  const [z] = await q('insert into rechnungszaehler values ($1, 1) on conflict (jahr) do update set stand = rechnungszaehler.stand + 1 returning stand', [jahr]);
  return `PF-${jahr}-${String(z.stand).padStart(4, '0')}`;
}
async function anlegen(q, kopf, positionen) {
  const [r] = await q(`insert into rechnung (nummer, art, partner_id, monat, bezug_id, absender, empfaenger, summe_cent, datum, faellig)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$9::date + $10::int) returning id, nummer`,
    [kopf.nummer, kopf.art, kopf.partner_id, kopf.monat, kopf.bezug_id ?? null, kopf.absender, kopf.empfaenger, positionen.reduce((s, p) => s + p.betrag_cent, 0), kopf.datum, kopf.ziel]);
  for (const p of positionen) await q('insert into rechnungsposition (rechnung_id, bestellung_id, text, netto_cent, betrag_cent) values ($1,$2,$3,$4,$5)', [r.id, p.bestellung_id, p.text, p.netto_cent, p.betrag_cent]);
  return r;
}

export const stellen = (partnerId, monat) => tx(async q => {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(monat)) throw new Eingabefehler('Bitte einen Monat auswählen.');
  if (monat >= heute().slice(0, 7)) throw new Eingabefehler(`${monatName(monat)} ist noch nicht abgeschlossen. Abrechnen lässt er sich ab dem 1. des Folgemonats.`);
  const [p] = await q('select * from partner where id = $1 for no key update', [partnerId]);
  if (!p) throw new NichtGefunden();
  const [e] = await q('select * from einstellung'), fehlt = fehltFuerRechnung(e, p);
  if (fehlt.length) throw new Eingabefehler('Für die Rechnung fehlen noch Angaben: ' + fehlt.join(', ') + '.');
  // Bestellungen festhalten, damit sich zwischen Berechnung und Speichern nichts ändert.
  await q('select id from bestellung where partner_id = $1 order by id for update', [partnerId]);
  const [doppelt] = await q("select nummer from rechnung where partner_id = $1 and monat = $2 and art = 'rechnung' and not storniert", [partnerId, monat + '-01']);
  if (doppelt) throw new Eingabefehler(`${monatName(monat)} ist mit ${doppelt.nummer} schon abgerechnet. Spätere Änderungen kommen auf die nächste Rechnung.`);
  const positionen = await offenePositionen(q, partnerId, monat);
  if (!positionen.length) throw new Eingabefehler(`Für ${monatName(monat)} gibt es nichts abzurechnen.`);
  const datum = heute();
  return anlegen(q, { nummer: await nummer(q, datum), art: 'rechnung', partner_id: partnerId, monat: monat + '-01', datum, ziel: e.zahlungsziel_tage,
    absender: { firma: e.firma, anschrift: e.anschrift, register: e.register, vertreter: e.vertreter, email: e.email, steuernummer: e.steuernummer, bank: e.bank },
    empfaenger: { firma: p.firma, strasse: p.strasse, plz: p.plz, ort: p.ort, land: LAENDER[p.land] || p.land, ust_id: p.ust_id } }, positionen);
});

export const stornieren = id => tx(async q => {
  await q('select 1 from partner where id = (select partner_id from rechnung where id = $1) for no key update', [id]);
  const [r] = await q('select * from rechnung where id = $1 for update', [id]);
  if (!r) throw new NichtGefunden();
  if (r.art !== 'rechnung' || r.storniert) throw new Eingabefehler('Dieses Dokument lässt sich nicht stornieren.');
  if (r.bezahlt_am) throw new Eingabefehler('Die Rechnung ist als bezahlt markiert. Nimm zuerst die Zahlung zurück.');
  const positionen = (await q('select * from rechnungsposition where rechnung_id = $1 order by id', [id])).map(p => ({ ...p, netto_cent: -p.netto_cent, betrag_cent: -p.betrag_cent }));
  await q('update rechnung set storniert = true where id = $1', [id]);
  const datum = heute();
  return anlegen(q, { ...r, nummer: await nummer(q, datum), art: 'storno', bezug_id: id, datum, ziel: 0 }, positionen);
});
export const letzterMonat = () => monatPlus(heute(), -1);
