# Rechnungsablage

Web-App für Rechnungen: PDFs laden, Rechnungsdatum und Rechnungssteller automatisch erkennen, benennen und ablegen – auf Mac, iPad und iPhone.

**App:** https://hamburg2026.github.io/rechnung/

## Funktionen

- **Hinzufügen** – PDFs auswählen oder hineinziehen. Die App liest den Text der PDF, bei E-Rechnungen (ZUGFeRD, Factur-X, XRechnung) die eingebetteten Daten und bei Scans per Texterkennung. Doppelte Rechnungen werden am Inhalt erkannt und übersprungen.
- **Erkennung nach festen Regeln** – kein KI-Modell: Rechnungsdatum hinter „Rechnungsdatum“, „Rechnung vom“, „Datum“ … (Liefer-, Leistungs- und Fälligkeitsdaten zählen nicht), Rechnungssteller über Suchbegriffe, von denen genau einer passen muss. Was nicht eindeutig ist, landet in **Zu prüfen**.
- **Rechnungen** – Ablage nach Rechnungssteller (darunter nach Jahr filterbar), Liste nach Monat oder Rechnungssteller gruppiert, Suche auch im Text der Rechnungen, PDF-Vorschau, Datum und Rechnungssteller von Hand korrigieren.
- **Gesamtbetrag** – wird mit erkannt: bei E-Rechnungen exakt aus den Daten, sonst hinter „Rechnungsbetrag“, „Gesamtbetrag“, „Zahlbetrag“, „Summe brutto“ … (bei mehreren Summen zählt die größte, also brutto). Steht in Liste und Detailansicht und lässt sich korrigieren.
- **Auswertung** – Summen je Monat oder Jahr, je Rechnungssteller (Anzahl, Summe, Durchschnitt) und je Tag, größte Rechnungen, Filter nach Jahr und Tag, Export als CSV für Excel/Numbers.
- **Einkäufe** – Einzelpositionen von Kassenbons und Einkaufsrechnungen (Produkt, Menge, Preis je Zeile), einschaltbar je Rechnungssteller oder per Knopf an einer Rechnung, bei E-Rechnungen exakt aus den Daten. Auswertung je Produkt mit Anzahl, Summe, Durchschnitts- und letztem Preis samt Preisänderung, Filter nach Jahr und Geschäft, CSV-Export.
- **Tags** – Rechnungen frei verschlagworten (z. B. „Steuer 2026“, „Auto“). Tags am Rechnungssteller vererben sich automatisch auf alle seine Rechnungen und lassen sich an der einzelnen Rechnung ergänzen oder entfernen. Filter in der Seitenleiste, Suche mit `#Tag`, Summen je Tag; alles wird mit abgeglichen und gesichert.
- **Rechnungssteller** – von Hand eingetragene Rechnungssteller werden automatisch in die Liste übernommen (mit Erkennungsmerkmalen aus der Rechnung: Name, USt-IdNr.) und mit abgeglichen; Regeln anlegen und bearbeiten, direkt aus dem Text einer Rechnung (mit Vorschlägen für USt-IdNr. und IBAN), `regeln.json` vom Mac übernehmen, „Zu prüfen“ mit neuen Regeln erneut prüfen.
- **Mac-Ablage übernehmen** – am Mac unter „Datensicherung“ den bisherigen Ablageordner wählen (mit oder ohne Jahresordner): Rechnungssteller = Ordnername, Datum = Anfang des Dateinamens (`2021-09-24_…` oder `20210924_…`).
- **ZIP-Export** – Ordnerstruktur `Ablage/Rechnungssteller/JJJJ-MM-TT_Rechnungssteller.pdf`.
- **iCloud-Abgleich** – gemeinsame, verschlüsselte Datei `rechnung-daten.enc.json` in iCloud Drive mit allen PDFs; beim Einlesen werden die Daten zusammengeführt (neue Rechnungen beider Geräte bleiben erhalten, die neuere Änderung gewinnt, Gelöschtes kommt nicht zurück). Gleiches Verfahren wie die Energie-App.
- **Datensicherung** – Export als JSON mit allen PDFs, optional mit Passwort verschlüsselt (AES-256-GCM, PBKDF2 mit 200.000 Runden); gleiches Format wie Energie- und Finance-App.

## Datenschutz

- Alle Rechnungen liegen nur auf dem jeweiligen Gerät im Browser (PDFs in IndexedDB, Angaben in localStorage). Im Repository ist kein persönlicher Datensatz.
- Erkennung und Texterkennung laufen vollständig im Browser. Die Bibliotheken dafür (pdf.js, Tesseract mit deutschen Sprachdaten) werden von der eigenen Adresse geladen, nicht von fremden Servern. Die App schickt keine Daten irgendwohin.
- Zwischen Geräten gelangen Daten nur über die verschlüsselte Datei, die du selbst in iCloud Drive ablegst.
- Die App funktioniert nach dem ersten Öffnen auch offline – einschließlich Texterkennung für Scans (die nötigen Dateien, ca. 12 MB, werden dabei einmalig gespeichert).
- Die App ist mit einem PIN gesperrt und lässt sich als App installieren (Safari: Teilen → Zum Home-Bildschirm). Das ist auch wichtig, weil Safari Website-Daten sonst nach 7 Tagen ohne Nutzung löschen darf.

Größe der Abgleichsdatei: etwa 1,33 × Summe der PDFs (100 Scans à 250 KB ≈ 33 MB).

## Entwicklung

```bash
npm install
npm run dev     # lokaler Server
npm test        # Erkennung und Abgleich testen
npm run build
```

Jeder Push auf `main` testet, baut und veröffentlicht die App über GitHub Actions auf GitHub Pages.
