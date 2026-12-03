# Coolify-Deployment: Healthcheck reparieren

Stand: 2026-12-03 · Größe: kleine Änderung (eine Zeile im `Dockerfile`)

## Anlass

T9-SMS-Battle soll über Coolify erreichbar sein. Nach dem Deploy antwortet die Domain mit **503**, Coolify zeigt den Dienst als **Degraded: Container running, Healthcheck unhealthy**.

## Ursache

- `Dockerfile:13` prüft `http://localhost:2000/healthz`.
- Im Image `node:24-alpine` steht `localhost` in `/etc/hosts` für `127.0.0.1` **und** `::1`. BusyBox-`wget` nimmt `::1` (IPv6).
- `server.js:229` lauscht nur auf `0.0.0.0` (IPv4). Der Check bekommt `Connection refused`.
- Der Container wird `unhealthy`, obwohl die App läuft. Coolifys Proxy (Traefik) leitet nur an Container mit Status `healthy` weiter. Die Domain landet dann auf Coolifys Auffang-Route, und die antwortet mit 503 (laut Coolify-Quelltext; Traefik allein würde 404 liefern).

Lokal nachgestellt mit dem echten `server.js` im selben Base-Image:

```
wget http://localhost:2000/healthz   → Connection refused   (Status: unhealthy)
wget http://127.0.0.1:2000/healthz   → {"ok":true}
```

## Ziel

- Der Container wird in Coolify `healthy`, die Domain liefert die App statt 503.
- Nach einem Deploy ist die App nach rund 10 Sekunden erreichbar, nicht erst nach 30.

## Nicht-Ziele

- Keine Änderung an `server.js`, `docker-compose.yml` oder am Spiel.
- Keine Änderung an der lokalen Nutzung (`npm start`, `docker compose up`).

## Was nicht passieren darf

- Der Healthcheck verschwindet oder wird so lasch, dass Coolify eine hängende App nicht mehr bemerkt.

## Wege

| Weg | Bewertung |
| --- | --- |
| **A: Healthcheck auf `127.0.0.1` umstellen** (gewählt) | Behebt die Ursache an der Stelle, an der sie liegt. Eine Zeile, kein Einfluss auf die App. |
| B: Server zusätzlich auf IPv6 lauschen lassen | Ändert das Verhalten der App wegen eines Fehlers im Check. Schlägt fehl, wenn IPv6 im Container abgeschaltet ist. |
| C: Healthcheck entfernen oder in Coolify abschalten | 503 wäre weg, aber Coolify bemerkt eine hängende App nicht mehr. |

Gewählt: **A**, von Axel am 2026-12-03 bestätigt.

## Änderung

`Dockerfile:13`, alt:

```dockerfile
HEALTHCHECK CMD wget -qO- http://localhost:2000/healthz || exit 1
```

neu:

```dockerfile
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1:2000/healthz || exit 1
```

`--interval=10s --timeout=3s` ist ein Vorschlag von Claude, nicht von Axel verlangt. Grund: Traefik ignoriert auch Container im Status `starting`, und mit dem Docker-Standard (30 s) läuft der erste Check erst 30 Sekunden nach dem Start. So lange käme nach jedem Deploy weiter der 503.

## Prüfung

- Echter `server.js` in `node:24-alpine` mit dem neuen Check: Status wird `healthy`.
- Gegenprobe mit dem alten Check: Status wird `unhealthy`.
- `npm test` bleibt grün.
- Ein vollständiger `docker build` ist in Claudes Sandbox bisher an `npm ci` gescheitert (Netz der Sandbox). Der Build auf Coolify ist davon nicht betroffen, er lief dort bereits durch.

## Danach, außerhalb des Codes

- Die Änderung muss nach `origin/main` gepusht und in Coolify neu deployt werden. Commit und Push erst auf Axels Wort.
- In Coolify `PUBLIC_URL` auf die öffentliche Domain setzen (z. B. `https://t9.example.de`). Sonst zeigen die QR-Codes auf die interne Container-IP (`172.x`).
- Ob der veröffentlichte Host-Port `2000:2000` in `docker-compose.yml` auf dem Coolify-Server bleiben soll, ist offen und nicht Teil dieser Änderung. Er macht die App zusätzlich ohne TLS direkt auf Port 2000 erreichbar.
