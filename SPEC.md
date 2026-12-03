# Spec: T9-SMS-Battle v1 (Weihnachtsfeier)

Stand: 28.11.2026 · ersetzt den Entwurf `../SPEC.md` vom 19.11.2026 für die erste spielbare Version.

Geändert am 03.12.2026: Das T9-Wörterbuch ist entfernt. Getippt wird nur noch per Mehrfachdruck. Neu sind die TV-Ansicht „Beitreten“, der Cursor mit den Pfeiltasten ◀ ▶, die Schrift, die sich der Textlänge anpasst, und die Prüfung der Zieltexte auf tippbare Zeichen.

## Idee

Mehrere Kolleg:innen tippen gleichzeitig dieselbe SMS auf einem nachgebauten Nokia-Handy im eigenen Smartphone-Browser, Buchstabe für Buchstabe per Mehrfachdruck. Ein großer Bildschirm zeigt alle Handys nebeneinander im Split-Screen wie bei alten Konsolenspielen, so dass das Publikum jeden Tastendruck sieht. Gewonnen hat, wer **am schnellsten und ohne einen einzigen Fehler** sendet.

## Drei Ansichten

| Ansicht | URL | Gerät | Zeigt | Kann |
| --- | --- | --- | --- | --- |
| Spielleitung | `/admin/<admin-token>` | Laptop | Spieler:innen mit QR-Codes, Rundensteuerung, Status (tippt / gesendet), Ergebnisse | Spieler:innen anlegen, jederzeit umbenennen, entfernen, Link erneuern; Zieltexte pflegen; Runde starten/beenden; TV umschalten |
| TV | `/tv/<tv-token>` | Großer Bildschirm / Beamer (Vollbild) | Lobby mit QR-Codes, Zieltext, Split-Screen aller Handys live, Rangliste, Gesamtwertung; auf Knopfdruck der Spielleitung jederzeit „Beitreten“ mit den QR-Codes | nur zuschauen |
| Handy | `/p/<spieler-token>` | Smartphone je Spieler:in | Zieltext oben, darunter das Nokia | per Mehrfachdruck tippen, über *Optionen → Senden* abschicken |

**Wer sieht den Zieltext?** Das TV und die Handys, und zwar erst ab „Los!“. Die Admin-Seite zeigt beim Spielen nur den Status („tippt…“, „✓ gesendet 0:12,3“), nicht die getippten Texte. Der Laptop der Spielleitung hängt also nicht am TV: Auf dem TV läuft die eigene TV-Seite, z. B. in einem zweiten Browserfenster auf dem zweiten Bildschirm.

## Ablauf

```mermaid
stateDiagram-v2
    [*] --> Lobby: Spieler:innen anlegen
    Lobby --> Countdown: Admin wählt Text, „Runde starten“
    Countdown --> Läuft: 3-2-1
    Läuft --> Ergebnis: alle gesendet / Zeitlimit / Admin beendet
    Ergebnis --> Countdown: nächste Runde
    Ergebnis --> Gesamtwertung: Admin schaltet TV um
```

1. **Spieler:innen anlegen:** Die Spielleitung legt N Spieler:innen an (Standard 5, max. 12). Jede:r bekommt einen eigenen Link mit 128-Bit-Zufallstoken und einen QR-Code dazu. Die Namen vergibt die Spielleitung (Standard „Spieler 1…n“).
2. **Lobby:** Das TV zeigt pro Spieler:in eine Kachel. Wer noch nicht verbunden ist, hat dort seinen QR-Code, wer verbunden ist, ein ✓. Die QR-Codes stehen auch auf der Admin-Seite (zum Vergrößern anklicken).
3. **Runde starten:** Die Spielleitung wählt einen vorbereiteten Text oder gibt einen eigenen ein (max. 160 Zeichen), setzt das Zeitlimit (Standard 180 s) und startet. Alle angelegten Spieler:innen nehmen teil. Erlaubt sind nur Zeichen, die auf einer Handytaste liegen: Buchstaben mit ä ö ü ß, Ziffern, Leerzeichen und `. , ? ! ' - :`. Andere Zeichen lehnt der Server ab und nennt sie, beim Start wie beim Speichern der Textliste.
4. **Countdown:** 3 s lang groß auf TV und Handy. Der Zieltext bleibt bis „Los!“ verborgen; das Handy vibriert beim Start.
5. **Läuft:** Jeder Tastendruck geht an den Server und erscheint sofort in der Kachel auf dem TV, mit Text, wartendem Buchstaben (unterstrichen), Cursor und Uhr. Gesendet wird über *Optionen → Senden*. Solange getippt wird, gehört der Bildschirm den Handys: Der Kopf mit dem Spielnamen entfällt, oben stehen nur Zieltext und Uhr.
6. **Ende:** Die Runde endet automatisch, sobald alle gesendet haben oder das Zeitlimit abgelaufen ist; die Spielleitung kann auch vorher beenden. Wer nicht gesendet hat, steht mit „nicht gesendet“ und dem bisher getippten Text unten in der Liste.
7. **Ergebnis:** Das TV zeigt die Rangliste mit allen gesendeten SMS; Fehler sind rot markiert, fehlende Zeichen durchgestrichen. Das Handy zeigt den eigenen Platz.

## Wertung

- **Vergleich:** exakt gegen den vorgegebenen Text, ohne Grammatik- oder Rechtschreibprüfung. Groß-/Kleinschreibung, Umlaute und Satzzeichen zählen. Nur Leerzeichen am Anfang und Ende werden ignoriert.
- **Fehler:** Levenshtein-Distanz, also falsche, fehlende und überzählige Zeichen.
- **Zeit:** Server-Uhr vom Ende des Countdowns bis zum Eingang von „Senden“.
- **Rangliste:**
  1. fehlerfrei, nach Zeit (der oder die Schnellste gewinnt die Runde)
  2. mit Fehlern, nach Fehlerzahl, dann nach Zeit
  3. nicht gesendet
- **Kein Sieg ohne fehlerfreie SMS:** Hat niemand fehlerfrei gesendet, gibt es in der Runde keine:n Gewinner:in; Platz 1 hat dann die wenigsten Fehler.
- **Gesamtwertung:** Siege, dann Zahl fehlerfreier Runden, dann Bestzeit. Punkte gibt es nicht, und Fehler werden nicht über die Runden addiert.
- **Namen:** Rangliste und Gesamtwertung zeigen immer den aktuellen Namen, auch wenn jemand nach der Runde umbenannt wurde.

## Schriftgröße und 160 Zeichen

Eine SMS hat höchstens 160 Zeichen, und die müssen auf Handy und TV zu sehen sein. Deshalb richtet sich die Schriftgröße nach dem Zieltext: Sie ist so groß, dass der ganze Zieltext plus eine Zeile Reserve ins Display passt. Kurze Texte stehen groß da und sind von weitem lesbar, lange werden kleiner.

- **TV (1920×1080, gemessen):** Bei 5 Handys steht „Frohe Weihnachten!“ mit 92 px in der Kachel, ein Text mit 160 Zeichen mit 38 px. Bei 12 Handys sind es 51 px und 21 px. Der Zieltext oben ist zwischen 43 px (160 Zeichen, drei Zeilen) und 81 px groß.
- **Handy:** Die Schrift schrumpft bis auf 16 px. Im Test passte ein Text mit 160 Zeichen damit auch auf einem kleinen Handy (360×640) ganz ins Display.
- **Überlauf:** Tippt jemand mehr, als ins Display passt, rollt es zur Zeile mit dem Cursor. Man sieht auf Handy und TV immer die Stelle, an der getippt wird.

## Handy: Nokia mit Mehrfachdruck

- Display im Grünton mit Pixelschrift, darunter zwei Softkeys, die Pfeiltasten ◀ ▶ und die Zifferntastatur. Die Systemtastatur des Smartphones bleibt aus.
- **2–9:** Mehrfachdruck. Jeder Druck auf dieselbe Taste blättert weiter (`2` → a, b, c, ä, 2). Nach knapp einer Sekunde Pause oder beim Druck auf eine andere Taste ist der Buchstabe übernommen. Für zwei Buchstaben derselben Taste hintereinander wartet man die Pause ab oder drückt eine Pfeiltaste.
- **◀ ▶:** bewegen den Cursor um ein Zeichen; getippt und gelöscht wird an der Cursorposition. Lang gedrückt springt der Cursor an den Anfang oder ans Ende. Wartet noch ein Buchstabe, übernimmt die Pfeiltaste ihn nur, ohne zu springen. Im Optionen-Menü blättern die Pfeile durch die Einträge.
- **0:** Leerzeichen, zweimal gedrückt die Ziffer 0.
- **1:** Satzzeichen per Mehrfachdruck (`. , ? ! ' - :`).
- **#:** wechselt Groß/Klein (Abc → abc → ABC). In „Abc“ wird nur der Satzanfang groß. Für ein großgeschriebenes Wort mitten im Satz muss man umschalten.
- **\*:** ohne Funktion.
- **Rechter Softkey „Löschen“:** kurz löscht das Zeichen vor dem Cursor, lang löscht alles. **Langes Drücken einer Ziffer** fügt die Ziffer selbst ein.
- **Linker Softkey „Optionen“:** Senden / Alles löschen.
- **Kein Wörterbuch:** Das Handy schlägt keine Wörter vor.
- Wer die Seite neu lädt, verliert den bereits übernommenen Text nicht (`localStorage`); die Uhr läuft weiter.

## Technik

- **Node.js ≥ 22**, ein Prozess: Express für die Seiten, Socket.IO für Live-Daten, `qrcode` für die QR-SVGs.
- **Frontend:** Vanilla-JS-Module ohne Build-Schritt. Tastatur-Engine und Wertung (`public/shared/`) nutzen Browser und Server gemeinsam.
- **Der Server ist die einzige Instanz für Uhr und Wertung.** Die Tastatur-Logik läuft im Browser, damit sich die Tasten ohne Verzögerung anfühlen.
- **Speicher:** In-Memory, gespiegelt nach `DATA_DIR/state.json` (Tokens, Spieler:innen, Texte, Ergebnisse). Eine laufende Runde übersteht einen Neustart nicht.
- **Zugriff:** Wer den Link hat, ist drin. Admin-, TV- und Spieler-Tokens sind getrennt. Die TV-Seite und die Handys bekommen nie Admin- oder fremde Spieler-Tokens. Ausnahme: Das TV zeigt in der Lobby und in der Ansicht „Beitreten“ die QR-Codes noch nicht verbundener Handys. „Beitreten“ schaltet die Spielleitung ein, auch während einer Runde; der nächste Rundenstart schaltet zurück.
- **QR-Adresse:** Die Adresse in den QR-Codes kommt aus dem Feld auf der Admin-Seite, sonst aus `PUBLIC_URL`, sonst aus der automatisch erkannten LAN-IP.
- **Hosting:** Dockerfile und `docker-compose.yml`. HTTPS ist optional; nur das Wach-Halten des Bildschirms (Wake Lock) braucht es.

## Nicht in v1

- Menüweg *Menü → Mitteilungen → Verfassen* (aus dem Entwurf), Klingeltöne
- Namenseingabe auf dem Handy, Beitreten über einen gemeinsamen Link
- Strafsekunden-Modell, CSV-Export
- Mehrere Events oder Räume parallel

## Abnahme

- [x] Admin legt 5 Spieler:innen an, jede:r bekommt einen eigenen QR-Code
- [x] TV zeigt Split-Screen mit Live-Text; Zieltext auf TV und Handy
- [x] Exakter Vergleich, Rangliste „schnellste fehlerfreie SMS gewinnt“
- [x] Alle vorbereiteten Standardtexte sind per Mehrfachdruck tippbar (Test)
- [ ] Generalprobe auf echten Handys (iOS Safari, Android Chrome) im Firmen-WLAN
- [ ] TV-Ansicht auf dem echten Bildschirm in 1920×1080 geprüft
