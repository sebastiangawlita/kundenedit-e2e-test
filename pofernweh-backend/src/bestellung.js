import { tx } from './db.js';
import { Eingabefehler, NichtGefunden, euro } from './html.js';

export const STATUS = {
  eingegangen: 'Neu', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt', bezahlt: 'Bezahlt',
  versandt: 'Versandt', storniert: 'Storniert', widerrufen: 'Widerrufen', erstattet: 'Erstattet',
};
// Angenommen, seit über sieben Tagen keine Zahlung gemeldet, nicht beendet. Hier fehlt oft nur die Meldung des Partners.
export const UNBEZAHLT = 'angenommen_am < now() - interval \'7 days\' and bezahlt_am is null and abgelehnt_am is null and storniert_am is null and widerrufen_am is null and erstattet_am is null';
// Ansprüche aus dem Kauf verjähren drei Jahre nach Jahresende. Danach werden die Kundendaten nicht mehr gebraucht.
export const FRIST = 'anonym_am is null and eingang_am < date_trunc(\'year\', now()) - interval \'3 years\'';
export const langeUnbezahlt = b => ['angenommen', 'versandt'].includes(b.status) && !b.bezahlt_am && Date.now() - b.angenommen_am > 7 * 864e5;
const zustandsfelder = ['status', 'angenommen_am', 'abgelehnt_am', 'bezahlt_am', 'versandt_am', 'storniert_am', 'widerrufen_am', 'erstattet_am', 'erstattet_cent', 'sendungsnummer', 'provision_bp', 'mindest_cent'];
const beendet = b => !!(b.abgelehnt_am || b.storniert_am || b.widerrufen_am || b.erstattet_am);

// Was mit einer Bestellung als Nächstes möglich ist. Kauf auf Rechnung heißt: Versand darf vor der Zahlung liegen.
export const AKTIONEN = {
  annehmen:   { knopf: 'Bestellung annehmen', text: 'Angenommen', geht: b => b.status === 'eingegangen' },
  ablehnen:   { knopf: 'Ablehnen', text: 'Abgelehnt', leise: true, frage: 'Bestellung wirklich ablehnen?', geht: b => b.status === 'eingegangen' },
  bezahlt:    { knopf: 'Zahlung erhalten', text: 'Zahlung erhalten', geht: b => b.angenommen_am && !b.bezahlt_am && !beendet(b) },
  versandt:   { knopf: 'Als versandt melden', text: 'Versandt', geht: b => b.angenommen_am && !b.versandt_am && !beendet(b) },
  stornieren: { knopf: 'Stornieren', text: 'Vor dem Versand storniert', leise: true, frage: 'Bestellung wirklich stornieren? Die Provision entfällt.', geht: b => b.angenommen_am && !b.versandt_am && !beendet(b) },
  widerruf:   { knopf: 'Widerruf eintragen', text: 'Vom Kunden widerrufen', leise: true, frage: 'Widerruf der ganzen Bestellung eintragen? Die Provision entfällt.', geht: b => b.versandt_am && !beendet(b) },
  erstattung: { knopf: 'Erstattung eintragen', text: 'Erstattet', leise: true, geht: b => b.bezahlt_am && b.versandt_am && !beendet(b) },
  erstattet:  { knopf: 'Geld zurückgezahlt', text: 'Kaufpreis zurückgezahlt', geht: b => b.bezahlt_am && b.widerrufen_am && !b.erstattet_am },
};
export const moegliche = b => Object.entries(AKTIONEN).filter(([, a]) => a.geht(b));

function statusVon(b) {
  if (b.abgelehnt_am) return 'abgelehnt';
  if (b.storniert_am) return 'storniert';
  if (b.erstattet_am) return 'erstattet';
  if (b.widerrufen_am) return 'widerrufen';
  if (b.versandt_am) return 'versandt';
  if (b.bezahlt_am) return 'bezahlt';
  return b.angenommen_am ? 'angenommen' : 'eingegangen';
}
const belegt = b => !(b.abgelehnt_am || b.storniert_am);

async function speichern(q, alt, neu) {
  await q(`update bestellung set ${zustandsfelder.map((f, i) => `${f} = $${i + 2}`).join(', ')} where id = $1`, [alt.id, ...zustandsfelder.map(f => neu[f])]);
  const rueck = (belegt(alt) - belegt(neu)) * alt.menge;
  if (rueck) await q('update produkt set bestand = greatest(0, bestand + $2) where id = $1', [alt.produkt_id, rueck]);
}
async function sperren(q, id, partnerId) {
  await q('select 1 from partner where id = (select partner_id from bestellung where id = $1) for no key update', [id]);
  const [b] = await q('select * from bestellung where id = $1 and ($2::bigint is null or partner_id = $2) for update', [id, partnerId]);
  if (!b) throw new NichtGefunden();
  return b;
}

// Satz zum Zeitpunkt der Zahlung: Startsatz in den ersten Monaten nach dem ersten Verkauf, danach der normale Satz.
async function satz(q, partnerId, jetzt) {
  const [p] = await q('select * from partner where id = $1', [partnerId]);
  const [{ start }] = await q(`select coalesce(min(bezahlt_am), $2) + $3 * interval '1 month' > $2 as start from bestellung where partner_id = $1`, [partnerId, jetzt, p.start_monate]);
  return { provision_bp: start ? p.start_bp : p.provision_bp, mindest_cent: p.mindest_cent };
}

export const aktion = (id, name, { partnerId, nutzerId, sendungsnummer = '', erstattungCent = 0 }) => tx(async q => {
  const b = await sperren(q, id, partnerId), a = Object.hasOwn(AKTIONEN, name) && AKTIONEN[name];
  if (!a || !a.geht(b)) throw new Eingabefehler('Dieser Schritt passt nicht mehr zum aktuellen Status. Bitte sieh dir die Bestellung noch einmal an.');
  const jetzt = new Date(), neu = { ...b };
  let text = a.text;
  if (name === 'annehmen') neu.angenommen_am = jetzt;
  if (name === 'ablehnen') neu.abgelehnt_am = jetzt;
  if (name === 'bezahlt') Object.assign(neu, { bezahlt_am: jetzt }, await satz(q, b.partner_id, jetzt));
  if (name === 'versandt') { neu.versandt_am = jetzt; neu.sendungsnummer = sendungsnummer.trim().slice(0, 100); if (neu.sendungsnummer) text += ', Sendungsnummer ' + neu.sendungsnummer; }
  if (name === 'stornieren') neu.storniert_am = jetzt;
  if (name === 'widerruf') neu.widerrufen_am = jetzt;
  if (name === 'erstattet') neu.erstattet_am = jetzt;
  if (name === 'erstattung') {
    const rest = b.waren_cent - b.erstattet_cent;
    if (erstattungCent < 1 || erstattungCent > rest) throw new Eingabefehler(`Erstatten lassen sich höchstens ${euro(rest)} (Warenwert ohne Versand).`);
    neu.erstattet_cent = b.erstattet_cent + erstattungCent;
    if (neu.erstattet_cent === b.waren_cent) neu.erstattet_am = jetzt;
    text += ': ' + euro(erstattungCent);
  }
  neu.status = statusVon(neu);
  await speichern(q, b, neu);
  await q('insert into ereignis (bestellung_id, art, text, vorher, nutzer_id) values ($1,$2,$3,$4,$5)', [id, name, text, Object.fromEntries(zustandsfelder.map(f => [f, b[f]])), nutzerId]);
  return text;
});

// Nur für PoFernweh: nimmt den letzten Schritt zurück, falls sich jemand verklickt hat.
export const zuruecknehmen = (id, nutzerId) => tx(async q => {
  const b = await sperren(q, id, null);
  if (b.anonym_am) throw new Eingabefehler('Die Kundendaten sind gelöscht. Der Status lässt sich nicht mehr zurücknehmen.');
  const [e] = await q('select * from ereignis where bestellung_id = $1 and vorher is not null and not zurueckgenommen order by id desc limit 1', [id]);
  if (!e) throw new Eingabefehler('Es gibt keinen Schritt, der sich zurücknehmen lässt.');
  await speichern(q, b, { ...b, ...e.vorher });
  await q('update ereignis set zurueckgenommen = true where id = $1', [e.id]);
  await q('insert into ereignis (bestellung_id, art, text, nutzer_id) values ($1, $2, $3, $4)', [id, 'korrektur', 'Zurückgenommen: ' + e.text, nutzerId]);
});
