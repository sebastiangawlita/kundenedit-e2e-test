# PoFernweh – Verwaltung und Partnerbereich

Eigenes Projekt neben der Website (`pofernweh/`). Node.js und PostgreSQL, ohne Framework.

## Was drin ist
- **Verwaltung (ihr):** Umsatz und Provision, Bestellungen, Kunden, Partner mit Logins, Produktfreigabe, Nachweise, Monatsabrechnung mit Gutschrift und Storno, Nachrichten, Protokoll.
- **Partnerbereich:** jeder Partner sieht nur seine eigenen Umsätze, Bestellungen, Kunden, Produkte und Rechnungen.
- **Bestellseite** `/bestellen/<kennung>`: Verkäufer ist der Partner. **Ab Werk geschlossen.** Sie öffnet nur über Einstellungen und erst, wenn Firmendaten, Rechtstexte und E-Mail-Versand da sind.
- **Widerrufsformular** `/widerruf`: immer offen. Bestätigt dem Kunden sofort den Eingang und benachrichtigt den Partner. Passen Bestellnummer und E-Mail nicht zusammen, landet der Widerruf nur bei euch unter „Widerrufe“.
- **Löschfrist:** Die Übersicht meldet Bestellungen, deren Kundendaten nach drei vollen Jahren gelöscht werden müssen. Löschen klickt ihr selbst.

## Online stellen (Vercel)
1. Neues, eigenes Vercel-Projekt anlegen, nicht das der Website. Root Directory: `pofernweh-backend`.
2. PostgreSQL-Datenbank mit Standort EU verbinden (zum Beispiel Neon über den Vercel Marketplace, Region Frankfurt). Die Adresse mit Connection Pooling verwenden.
3. Umgebungsvariablen setzen. Alle sind geheim und gehören nicht in Git:

| Name | Inhalt |
| --- | --- |
| `DATABASE_URL` | Adresse der Datenbank |
| `APP_SECRET` | mindestens 32 zufällige Zeichen (`openssl rand -hex 32`). Nie ändern, sonst müssen alle ihre Handy-Codes neu einrichten |
| `SETUP_CODE` | mindestens 16 zufällige Zeichen, nur für das erste Konto. Danach löschen |
| `APP_URL` | Adresse des Backends, zum Beispiel `https://partner.deine-domain.de` |
| `NODEJS_HELPERS` | `0` |
| `MAIL_API_KEY`, `MAIL_ABSENDER` | Zugang zu Resend und bestätigte Absenderadresse. Ohne beide wird nichts verschickt |

4. Deployen und danach einmal prüfen, ob die Anmeldung durchläuft. Die Tabellen legt der Build selbst an. Vorschau-Deployments brauchen eine eigene Datenbank, sonst arbeiten sie mit den echten Daten.
5. `/einrichten` öffnen und das Verwaltungskonto anlegen.
6. Beim Datenbankanbieter tägliche Sicherungen einschalten.

## Mit der Website verbinden
Bei jedem freigegebenen Produkt steht in der Verwaltung der fertige Eintrag für `pofernweh/partner.js`. Ändert ein Partner Preis, Versand oder Lieferzeit, muss der Eintrag dort neu übernommen werden.

## Lokal starten
```
npm install
export DATABASE_URL=postgres://... APP_SECRET=... SETUP_CODE=...
npm run migrate
DEMO_PASSWORT=... npm run demo    # nur leere Datenbank, erfundene Daten
npm start
TEST_DATABASE_URL=postgres://.../pf_test npm test    # löscht den Inhalt der Testdatenbank
```
Zugang verloren: `npm run zugang -- name@firma.de` erzeugt einen neuen Link.

## So wird gerechnet (Anlage 1 des Händlervertrags)
Provision entsteht mit der Zahlung, auf den Warenwert ohne Umsatzsteuer und Versand. Der Satz wird bei Zahlung festgehalten. Bei Widerruf, Storno und voller Erstattung ist sie null, bei Teilerstattung zählt der Rest. Änderungen nach der Rechnung kommen automatisch auf die nächste. Berechnet wird nur an einer Stelle: Ansicht `bestellwert` in `db/001_start.sql`. Datenbankänderungen kommen als neue Datei `db/002_….sql` dazu.
