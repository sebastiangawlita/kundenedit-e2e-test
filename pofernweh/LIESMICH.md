# PoFernweh – Partnerlink-Fassung

Kopie von pofernweh-vorschau.vercel.app (Stand 30.12.2026), umgebaut von Shop-Vorschau auf Partnerlinks. Reines HTML, CSS und JavaScript, kein Build nötig.

## Partner eintragen
`partner.js` öffnen und je Modell Anbieter, Partnerlink, Preis und Stand-Datum eintragen. Ohne Link zeigt die Seite „Der Link zum Anbieter folgt.“

## Vor dem Livegang
1. Gelbe Platzhalter in `impressum/`, `datenschutz/` und `partnerlinks/` ausfüllen (Rechtstexte von Anwalt oder Rechtstext-Dienst).
2. Produktnamen, Bilder und Daten an die echten Geräte der Anbieter anpassen.
   Wichtig: Sobald ein Modell in `partner.js` einen Link hat, müssen alle Texte zu diesem Modell umgeschrieben werden, die es noch „Entwurf“ nennen oder Daten als „noch offen“ bezeichnen (Produktseite, Vergleich, Häufige Fragen, Ratgeber). Einige Hinweise blendet die Seite dann automatisch aus (`data-ohne-link`), der Rest steht sonst neben Preis und Anbieterlink. Das Livegang-Skript listet jede betroffene Stelle mit Textauszug auf und bricht ab, bis sie bereinigt sind.
3. `node tools/livegang.js https://www.deine-domain.de` ausführen. Das entfernt „Vorschau“ aus den Titeln, gibt die Seiten für Suchmaschinen frei und erzeugt Sitemap, robots.txt und strukturierte Daten. Das Skript bricht ab, solange Platzhalter offen sind.

`/reisevorschau/` bleibt ein Entwurf und für Suchmaschinen gesperrt.
