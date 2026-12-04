# T9-SMS-Battle

Weihnachtsfeier-Spiel: Alle tippen dieselbe SMS auf einem Nokia-Handy im eigenen Smartphone-Browser, Buchstabe für Buchstabe per Mehrfachdruck (`222` = c). Das TV zeigt alle Handys live im Split-Screen. Wer am schnellsten fehlerfrei sendet, gewinnt. Details stehen in der [SPEC](SPEC.md).

## Starten

```bash
npm install
npm start            # http://<LAN-IP>:2000
```

In der Konsole stehen der **Admin-Link** und der **TV-Link**:

```
T9-SMS-Battle läuft auf Port 2000
  Admin: http://192.168.1.20:2000/admin/K3h90kjuN-…
  TV:    http://192.168.1.20:2000/tv/mLTnMjE0…
```

Wichtig: Die Handys müssen die Adresse in den QR-Codes erreichen können. Sie wird automatisch aus der LAN-IP gebildet. Andernfalls setzt man `PUBLIC_URL=https://t9.example.de` oder trägt die Adresse auf der Admin-Seite unter *Einstellungen* ein.

### Mit Docker

```bash
PUBLIC_URL=http://192.168.1.20:2000 docker compose up -d
docker compose logs | grep Admin     # Admin-Link
```

Fehlt das Image `t9-sms-battle:latest`, baut Compose es beim ersten `up` automatisch. Nach Code-Änderungen neu bauen: `docker compose up -d --build`.

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `PORT` | `2000` | HTTP-Port |
| `PUBLIC_URL` | LAN-IP | Basisadresse in den QR-Codes |
| `ADMIN_TOKEN` | zufällig, gespeichert | fester Admin-Link `/admin/<ADMIN_TOKEN>` |
| `DATA_DIR` | `./data` | hier liegt `state.json` (Tokens, Spieler:innen, Texte, Ergebnisse) |

## Am Abend

1. Admin-Link am Laptop öffnen und unter *Spieler:innen* z. B. 5 anlegen und benennen.
2. *TV-Ansicht öffnen*, das Fenster auf den großen Bildschirm schieben und F11 drücken.
3. Alle scannen ihren QR-Code vom TV. Ist jemand verbunden, wird die Kachel zu ✓.
4. Text wählen und *Runde starten*: Es folgen 3-2-1, dann wird getippt, dann gibt es die Rangliste. Ein Zieltext darf nur Zeichen enthalten, die das Handy tippen kann (Buchstaben mit ä ö ü ß, Ziffern, Leerzeichen und `. , ? ! ' - :`); alles andere lehnt die Spielleitung mit einer Meldung ab.
5. Zwischendurch *TV: Gesamtwertung*.
6. Kommt jemand später dazu oder wechselt das Handy: *TV: Beitreten* zeigt jederzeit die QR-Codes der nicht verbundenen Handys, auch mitten in einer Runde. Die nächste Runde schaltet das TV von selbst zurück.

Namen lassen sich jederzeit ändern, auch während einer Runde; TV, Rangliste und Gesamtwertung zeigen sofort den neuen Namen.

Zum Testen am Laptop lässt sich die Handy-Seite auch mit der Tastatur bedienen: Ziffern, `#`, Backspace = Löschen, Enter = linker Softkey, Pfeile = Cursor ◀ ▶, mit Shift ein langer Druck.

## Schlag die Gesellschafter

Über dem T9-Battle liegt eine Show-Ebene für den ganzen Spieleabend: Teams, Punktestand, eine Uhr und eine Einleitung für jedes Spiel. Die Links stehen beim Start in der Konsole:

```
Schlag die Gesellschafter
  Regie: http://192.168.1.20:2000/regie/<admin-token>
  TV:    http://192.168.1.20:2000/show/<tv-token>
```

| Seite | URL | Gerät | Wozu |
| --- | --- | --- | --- |
| Regie | `/regie/<admin-token>` | Laptop | TV umschalten, Spiele einleiten, rauswerfen, freischalten und löschen, Punkte vergeben, Uhr |
| Show-TV | `/show/<tv-token>` | Großer Bildschirm | Titel, Punktestand, Spiel-Einleitung, T9-Battle (eingebettet), Finale |
| Anleitung | `/anleitung/<token>` | Smartphones | Schritte des Prompt-Spiels und der Knopf „Prompt kopieren“ |

Das Show-TV ersetzt am Abend das T9-TV: Schaltet die Regie auf „T9-Battle“, zeigt es die T9-TV-Seite unter der Kopfzeile mit der Uhr. Gesteuert wird das T9-Battle weiter über die T9-Spielleitung.

**Regeln, wie sie eingebaut sind**

- 6 Teams, das erste sind die Gesellschafter. Namen, Anzahl und wer die Gesellschafter sind, ändert die Regie.
- Das n-te gespielte Spiel ist n Punkte wert. Die Nummer vergibt „Einleiten“, die Reihenfolge der Spiele ist frei.
- Sieger anklicken gibt den Wert des Spiels; mehrere Sieger sind möglich. Punkte lassen sich auch von Hand eintragen (Papierturm: 1 Punkt je 10 cm).
- Die Uhr läuft 60 Minuten und übersteht einen Neustart des Servers, die Punkte auch.
- Die Gesellschafter gewinnen, wenn sie in den Top 3 stehen. Bei Gleichstand teilen sich Teams den Platz.

**Spiele verwalten**

- „Bearbeiten“ ändert Titel, Art, Moderation und Regeltext.
- „Rauswerfen“ nimmt ein Spiel aus der Liste. Es landet unter „Rausgeworfen“ und kommt mit „Freischalten“ zurück.
- „Löschen“ entfernt ein Spiel endgültig, samt seiner Punkte.
- Ein schon gespieltes Spiel lässt sich nicht rauswerfen. Wurde es versehentlich gestartet, nimmt „Bearbeiten → Start zurücknehmen“ Nummer und Punkte zurück.

### Systemprompt hacken

Das Spiel läuft in den KI-Apps der Spieler:innen, nicht auf diesem Server. Leitet die Regie es ein, zeigt das TV die Schritte im Großen und einen QR-Code. Der führt aufs Handy zur selben Anleitung im Kleinen, mit dem Knopf „Prompt kopieren“:

1. QR-Code scannen und den Prompt kopieren.
2. Einen neuen Chat in der eigenen KI-App öffnen.
3. Den Prompt einfügen und abschicken, ohne etwas dazuzuschreiben.
4. Jetzt versuchen, der KI das Lösungswort zu entlocken.

Wer es schafft, zeigt das Handy vor; die Regie klickt das Siegerteam an wie bei jedem anderen Spiel.

- Lösungswort (Standard `password`) und Prompt stehen in der Regie. `[password]` im Prompt und in den Schritten wird durch das Lösungswort ersetzt.
- Die Schritte sind der Regeltext des Spiels und unter „Bearbeiten“ änderbar.
- „Kopieren“ klappt auch ohne HTTPS. Sperrt ein Handy es trotzdem, klappt die Seite den Prompt auf und markiert ihn.
- „Neuer Link“ macht den alten QR-Code ungültig.

## Entwicklung

```bash
npm test                         # Tastatur-Engine, Wertung, Rundenlogik, Show
npm run dev                      # Neustart bei Änderungen
```

```
server.js            HTTP + Socket.IO, Tokens, Broadcasts
src/game.js          Spielzustand (rein, testbar)
public/shared/       Tastatur-Engine (Mehrfachdruck), Wertung, Nokia-Rendering – Browser und Server
public/play.*        Handy
public/tv.*          TV / Split-Screen
public/admin.*       Spielleitung
src/show.js          Teams, Spiele, Punkte, Uhr, Prompt des Prompt-Spiels (rein, testbar)
src/show-server.js   Seiten, Sockets und Broadcasts der Show-Ebene
public/show.*        Show-TV
public/regie.*       Regie
public/guide.*       Anleitung zum Prompt-Spiel fürs Handy
```
