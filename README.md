# T9-SMS-Battle

Weihnachtsfeier-Spiel: Alle tippen dieselbe SMS auf einem Nokia-Handy mit T9 im eigenen Smartphone-Browser, das TV zeigt alle Handys live im Split-Screen. Wer am schnellsten fehlerfrei sendet, gewinnt. Details stehen in der [SPEC](SPEC.md).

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
4. Text wählen und *Runde starten*: Es folgen 3-2-1, dann wird getippt, dann gibt es die Rangliste.
5. Zwischendurch *TV: Gesamtwertung*.

Zum Testen am Laptop lässt sich die Handy-Seite auch mit der Tastatur bedienen: Ziffern, `*`, `#`, Backspace = Löschen, Enter = linker Softkey, Pfeile = ▲▼, mit Shift ein langer Druck.

## Entwicklung

```bash
npm test                         # T9-Engine, Wertung, Rundenlogik
npm run dev                      # Neustart bei Änderungen
node scripts/build-dict.mjs      # Wörterbuch neu bauen (FrequencyWords, CC BY-SA 4.0)
```

```
server.js            HTTP + Socket.IO, Tokens, Broadcasts
src/game.js          Spielzustand (rein, testbar)
public/shared/       T9-Engine, Wertung, Nokia-Rendering – Browser und Server
public/play.*        Handy
public/tv.*          TV / Split-Screen
public/admin.*       Spielleitung
public/dict/de.txt   30.000 häufigste deutsche Wörter
```
