# Coolify-Healthcheck Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Container wird in Coolify `healthy`, damit die Domain die App statt 503 liefert.

**Architecture:** Nur die `HEALTHCHECK`-Zeile im `Dockerfile` ändert sich: Ziel `127.0.0.1` statt `localhost`, Intervall 10 s. App und Compose-Datei bleiben unverändert.

**Tech Stack:** Docker (`node:24-alpine`, BusyBox-`wget`), Node 24, Express 5.

**Spec:** `docs/superpowers/specs/2026-12-03-coolify-healthcheck-design.md`

## Global Constraints

- Geändert wird ausschließlich `Dockerfile:13`. Keine Änderung an `server.js`, `docker-compose.yml`, `public/`, `src/`.
- Der Healthcheck bleibt erhalten und prüft weiter `/healthz` auf Port `2000`.
- Neue Zeile, wörtlich: `HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1:2000/healthz || exit 1`
- Commit und Push erst auf Axels ausdrückliches Wort.

## Review Focus

- **Container ohne IPv6:** `127.0.0.1` funktioniert auch dann. Durch Schritt 4 in Task 1 abgedeckt (der Check läuft über IPv4).
- **Langsamer Start:** Die App lauscht in unter einer Sekunde, der erste Check läuft nach 10 s. Kein eigener Test nötig.
- **`PORT` in Coolify überschrieben:** Der Check bleibt fest auf `2000`, genau wie `EXPOSE 2000` und `ports: 2000:2000`. Bewusst nicht Teil dieser Änderung. `PORT` in Coolify nicht setzen.
- **Vollständiger Image-Build:** In der Sandbox scheitert `npm ci` am Netz. Schritt 5 prüft deshalb nur die Syntax des `Dockerfile`. Den echten Build prüft der Deploy in Task 2.

---

### Task 1: Healthcheck auf `127.0.0.1` umstellen

**Files:**
- Modify: `Dockerfile:13`

Prüfbefehl für Schritt 1 und 4. Er liest das Check-Kommando aus dem `Dockerfile` und startet den echten `server.js` im Base-Image (braucht `node_modules`, sonst vorher `npm ci`):

```bash
HC=$(sed -n 's/^HEALTHCHECK.* CMD //p' Dockerfile)
docker rm -f t9-hc-check >/dev/null 2>&1
docker run -d --name t9-hc-check -v "$PWD":/app:ro -w /app --user node \
  --tmpfs /data:uid=1000,gid=1000 -e NODE_ENV=production -e PORT=2000 -e DATA_DIR=/data \
  --health-cmd "$HC" --health-interval 3s --health-retries 3 \
  node:24-alpine node server.js >/dev/null
until s=$(docker inspect --format '{{.State.Health.Status}}' t9-hc-check); [ "$s" != starting ]; do sleep 1; done
echo "$HC => $s"; docker rm -f t9-hc-check >/dev/null
```

- [ ] **Step 1: Prüfbefehl mit dem alten Check ausführen**

Expected: `wget -qO- http://localhost:2000/healthz || exit 1 => unhealthy`

- [ ] **Step 2: `Dockerfile:13` ersetzen**

Alt: `HEALTHCHECK CMD wget -qO- http://localhost:2000/healthz || exit 1`
Neu: die Zeile aus *Global Constraints*.

- [ ] **Step 3: Sicherstellen, dass nichts anderes geändert wurde**

Run: `git diff --stat -- . ':!docs'`
Expected: genau `Dockerfile | 2 +-`

- [ ] **Step 4: Prüfbefehl mit dem neuen Check ausführen**

Expected: `wget -qO- http://127.0.0.1:2000/healthz || exit 1 => healthy`

- [ ] **Step 5: Syntax des Dockerfile prüfen**

Run: `docker build --check .`
Expected: `Check complete, no warnings found.`

- [ ] **Step 6: Tests laufen lassen**

Run: `npm test`
Expected: `pass 17`, `fail 0`

### Task 2: Ausliefern (erst auf Axels Wort)

**Files:**
- Commit: `Dockerfile`, `docs/superpowers/specs/2026-12-03-coolify-healthcheck-design.md`, `docs/superpowers/plans/2026-12-03-coolify-healthcheck.md`

- [ ] **Step 1: Commit auf `main`**

```bash
git add Dockerfile docs/superpowers
git commit -m "fix: Healthcheck über 127.0.0.1 statt localhost (Coolify 503)"
```

- [ ] **Step 2: Push nach `origin/main`**

Run: `git push origin main`
Der Remote ist eine SSH-Adresse. Falls SSH in der Sandbox nicht geht: `git push https://github.com/realAP/t9-battle.git main`.

- [ ] **Step 3: Axel deployt in Coolify neu und setzt `PUBLIC_URL` auf die öffentliche Domain**

Expected: Status `Running (healthy)` statt `Degraded`. `https://<domain>/healthz` liefert `{"ok":true}`.
