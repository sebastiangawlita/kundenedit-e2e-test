// Jede Nachricht landet zuerst in der Tabelle mail. Verschickt wird sie nur, wenn ein Versanddienst eingerichtet ist.
import { q } from './db.js';

export const mailAktiv = () => !!(process.env.MAIL_API_KEY && process.env.MAIL_ABSENDER);
export async function vormerken(dbq, an, betreff, inhalt, bestellungId = null) {
  if (!an) return null;
  return (await dbq('insert into mail (an, betreff, inhalt, bestellung_id) values ($1,$2,$3,$4) returning id', [an, betreff, inhalt, bestellungId]))[0].id;
}
export async function senden(ids) {
  if (!mailAktiv()) return;
  await Promise.all(ids.filter(Boolean).map(async id => {
    const [m] = await q('select * from mail where id = $1 and gesendet_am is null', [id]);
    if (!m) return;
    try {
      const antwort = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(6000),
        headers: { Authorization: 'Bearer ' + process.env.MAIL_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': 'pf-mail-' + id },
        body: JSON.stringify({ from: process.env.MAIL_ABSENDER, to: [m.an], subject: m.betreff, text: m.inhalt }),
      });
      if (!antwort.ok) throw new Error('Versanddienst antwortet mit ' + antwort.status);
      await q("update mail set gesendet_am = now(), fehler = '' where id = $1", [id]);
    } catch (fehler) {
      await q('update mail set fehler = $2 where id = $1', [id, String(fehler.message).slice(0, 200)]);
    }
  }));
}
