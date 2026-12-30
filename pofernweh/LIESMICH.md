# PoFernweh – Partnerlink-Fassung

Kopie von pofernweh-vorschau.vercel.app (Stand 30.12.2026), umgebaut von Shop-Vorschau auf Partnerlinks. Reines HTML, CSS und JavaScript, kein Build nötig.

## Partner eintragen
`partner.js` öffnen und je Modell Anbieter, Partnerlink, Preis und Stand-Datum eintragen. Ohne Link zeigt die Seite „Der Link zum Anbieter folgt.“

## Vor dem Livegang
1. Gelbe Platzhalter in `impressum/`, `datenschutz/` und `partnerlinks/` ausfüllen (Rechtstexte von Anwalt oder Rechtstext-Dienst).
2. Produktnamen, Bilder und Daten an die echten Geräte der Anbieter anpassen.
3. `node tools/livegang.js https://www.deine-domain.de` ausführen. Das entfernt „Vorschau“ aus den Titeln, gibt die Seiten für Suchmaschinen frei und erzeugt Sitemap, robots.txt und strukturierte Daten. Das Skript bricht ab, solange Platzhalter offen sind.

`/reisevorschau/` bleibt ein Entwurf und für Suchmaschinen gesperrt.
