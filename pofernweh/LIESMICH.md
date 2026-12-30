# PoFernweh – Website

Marktplatz für Po-Duschen: Kunden bestellen über PoFernweh, Händler verkaufen, kassieren und liefern. Reines HTML, CSS und JavaScript, kein Build nötig. Bestellungen laufen über das eigene Projekt `pofernweh-backend`.

## Händler eintragen
In der Verwaltung zeigt jedes freigegebene Produkt den fertigen Eintrag für `partner.js`. Ohne `url` steht auf der Website „Noch nicht bestellbar“. Ändert ein Händler Preis, Versand oder Lieferzeit, muss der Eintrag hier mitgeändert werden.

## Vor dem Livegang
1. `tools/firma.json` ausfüllen. Daraus füllt das Livegang-Skript Impressum, Datenschutz und Nutzungsbedingungen und setzt den Link auf das Widerrufsformular. Rechtstexte vorher anwaltlich prüfen lassen und `rechtstexte_geprueft` auf `ja` setzen.
   Der Datenschutztext setzt voraus: Vercel mit Pro-Tarif (nur dort gilt der Vertrag zur Auftragsverarbeitung) sowie Verträge zur Auftragsverarbeitung mit Resend und dem Datenbankanbieter. Kommt ein anderer Dienst, Analyse oder Werbung dazu, muss der Text geändert werden.
2. Produktnamen, Bilder und Daten an die echten Geräte der Händler anpassen.
   Wichtig: Sobald ein Modell in `partner.js` einen Link hat, müssen alle Texte zu diesem Modell umgeschrieben werden, die es noch „Entwurf“ nennen oder Daten als „noch offen“ bezeichnen (Produktseite, Vergleich, Häufige Fragen, Ratgeber). Einige Hinweise blendet die Seite dann automatisch aus (`data-ohne-link`), der Rest steht sonst neben Preis und Bestellknopf. Das Livegang-Skript listet jede betroffene Stelle mit Textauszug auf und bricht ab, bis sie bereinigt sind.
3. `node tools/livegang.js https://www.deine-domain.de` ausführen. Das entfernt „Vorschau“ aus den Titeln, gibt die Seiten für Suchmaschinen frei und erzeugt Sitemap, robots.txt, llms.txt und strukturierte Daten. Das Skript bricht ab, solange Platzhalter offen sind.

Wird ein Ratgeber überarbeitet, auch das Datum bei „Stand“ ändern. Es landet in Sitemap und strukturierten Daten.

`/reisevorschau/` bleibt ein Entwurf und für Suchmaschinen gesperrt.
