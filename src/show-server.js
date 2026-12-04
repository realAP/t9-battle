// Show-Ebene: Seiten, Sockets und Broadcasts für „Schlag die Gesellschafter“.
// Rollen:  regie (Admin-Token) · show (TV- oder Admin-Token)
// Die Anleitung zum Prompt-Spiel (/anleitung/<token>) ist eine einfache Seite ohne Socket.

export const SHOW_ROLES = new Set(['regie', 'show']);

export function attachShow({ app, io, game, show, save, baseUrl, qr, guard }) {
  const isGuide = (t) => t === show.guideToken;
  app.get('/regie/:token', guard((t) => t === game.adminToken, 'regie.html'));
  app.get('/show/:token', guard((t) => t === game.tvToken || t === game.adminToken, 'show.html'));
  app.get('/anleitung/:token', guard(isGuide, 'guide.html'));
  app.get('/anleitung/:token/data', (req, res) => {
    if (!isGuide(req.params.token)) return res.status(404).json({ error: 'Link nicht mehr gültig' });
    res.set('Cache-Control', 'no-store').json(show.guide());
  });

  /** Darf diese Verbindung rein? `null` heißt: keine Show-Rolle, das entscheidet der T9-Teil. */
  function authorize(role, token) {
    if (!SHOW_ROLES.has(role)) return null;
    if (role === 'regie') return token === game.adminToken;
    return token === game.tvToken || token === game.adminToken;
  }

  /** Link und QR-Code zur Anleitung des Prompt-Spiels. */
  async function guideLink() {
    const url = `${baseUrl()}/anleitung/${show.guideToken}`;
    return { url, qr: await qr(url) };
  }

  async function showState() {
    return { ...show.publicState(Date.now()), guide: await guideLink() };
  }

  async function regieState() {
    const base = baseUrl();
    return {
      ...show.publicState(Date.now()),
      guide: await guideLink(),
      prompt: show.prompt,
      urls: {
        show: `${base}/show/${game.tvToken}`,
        t9Admin: `${base}/admin/${game.adminToken}`,
      },
    };
  }

  async function broadcast() {
    io.to('regie').emit('show', await regieState());
    io.to('show').emit('show', await showState());
  }

  io.on('connection', async (socket) => {
    const { role } = socket.handshake.auth ?? {};
    if (!SHOW_ROLES.has(role)) return;

    if (role === 'show') {
      socket.join('show');
      socket.emit('show', await showState());
      return;
    }

    // Regie
    socket.join('regie');
    socket.emit('show', await regieState());
    socket.on('cmd', async (cmd, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const now = Date.now();
        switch (cmd?.type) {
          case 'screen':
            show.setScreen(cmd.screen);
            break;
          case 'startGame':
            show.startGame(cmd.id);
            break;
          case 'resetGame':
            show.resetGame(cmd.id);
            break;
          case 'setEnabled':
            show.setEnabled(cmd.id, cmd.enabled);
            break;
          case 'toggleWinner':
            show.toggleWinner(cmd.gameId, cmd.teamId);
            break;
          case 'award':
            show.setAward(cmd.gameId, cmd.teamId, cmd.points);
            break;
          case 'updateGame':
            show.updateGame(cmd.id, cmd);
            break;
          case 'addGame':
            show.addGame();
            break;
          case 'removeGame':
            show.removeGame(cmd.id);
            break;
          case 'addTeam':
            show.addTeam();
            break;
          case 'removeTeam':
            show.removeTeam(cmd.id);
            break;
          case 'renameTeam':
            show.renameTeam(cmd.id, cmd.name);
            break;
          case 'setGesellschafter':
            show.setGesellschafter(cmd.id);
            break;
          case 'timer':
            if (cmd.action === 'start') show.startTimer(now);
            else if (cmd.action === 'pause') show.pauseTimer(now);
            else if (cmd.action === 'reset') show.resetTimer(cmd.minutes);
            else throw new Error('Unbekannte Uhr-Aktion');
            break;
          case 'resetScores':
            show.resetScores();
            break;
          case 'setPrompt':
            show.setPrompt(cmd);
            break;
          case 'newGuideToken':
            show.newGuideToken();
            break;
          default:
            throw new Error('Unbekannter Befehl');
        }
        save();
        await broadcast();
        reply({ ok: true });
      } catch (err) {
        reply({ ok: false, error: err.message });
      }
    });
  });

  return { authorize, broadcast };
}
