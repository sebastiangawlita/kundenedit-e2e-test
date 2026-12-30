# PoFernweh – Website

Marktplatz für Po-Duschen: Kunden bestellen über PoFernweh, Händler verkaufen, kassieren und liefern. Reines HTML, CSS und JavaScript, kein Build nötig. Bestellungen laufen über das eigene Projekt `pofernweh-backend`.

## Händler eintragen
In der Verwaltung zeigt jedes freigegebene Produkt den fertigen Eintrag für `partner.js`. Ohne `url` steht auf der Website „Noch nicht bestellbar“. Ändert ein Händler Preis, Versand oder Lieferzeit, muss der Eintrag hier mitgeändert werden.

## Vor dem Livegang
1. Gelbe Platzhalter in `impressum/`, `datenschutz/`, `nutzungsbedingungen/` und `so-bestellst-du/` ausfüllen (Rechtstexte von Anwalt oder Rechtstext-Dienst).
2. Produktnamen, Bilder und Daten an die echten Geräte der Händler anpassen.
   Wichtig: Sobald ein Modell in `partner.js` einen Link hat, müssen alle Texte zu diesem Modell umgeschrieben werden, die es noch „Entwurf“ nennen oder Daten als „noch offen“ bezeichnen (Produktseite, Vergleich, Häufige Fragen, Ratgeber). Einige Hinweise blendet die Seite dann automatisch aus (`data-ohne-link`), der Rest steht sonst neben Preis und Bestellknopf. Das Livegang-Skript listet jede betroffene Stelle mit Textauszug auf und bricht ab, bis sie bereinigt sind.
3. `node tools/livegang.js https://www.deine-domain.de` ausführen. Das entfernt „Vorschau“ aus den Titeln, gibt die Seiten für Suchmaschinen frei und erzeugt Sitemap, robots.txt und strukturierte Daten. Das Skript bricht ab, solange Platzhalter offen sind.

`/reisevorschau/` bleibt ein Entwurf und für Suchmaschinen gesperrt.
