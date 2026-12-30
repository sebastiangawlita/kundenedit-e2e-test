import pg from 'pg';

pg.types.setTypeParser(20, Number);            // bigint
pg.types.setTypeParser(1700, Number);          // numeric
pg.types.setTypeParser(1082, wert => wert);    // date bleibt 'JJJJ-MM-TT'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL fehlt');
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4, idleTimeoutMillis: 10000 });
pool.on('error', fehler => console.error('Datenbankverbindung:', fehler.message));

export const q = async (sql, werte) => (await pool.query(sql, werte)).rows;

// Sperren immer in dieser Reihenfolge holen: Partner, Bestellungen, Produkt, Rechnungszähler.
export async function tx(arbeit, nochmal = true) {
  const verbindung = await pool.connect();
  try {
    await verbindung.query('begin');
    const ergebnis = await arbeit(async (sql, werte) => (await verbindung.query(sql, werte)).rows);
    await verbindung.query('commit');
    return ergebnis;
  } catch (fehler) {
    await verbindung.query('rollback').catch(() => {});
    if (fehler.code !== '40P01' || !nochmal) throw fehler;
  } finally {
    verbindung.release();
  }
  return tx(arbeit, false); // einmal wiederholen, wenn sich zwei Vorgänge gegenseitig blockiert haben
}
