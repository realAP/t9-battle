// Show-Ebene: Seiten, Sockets und Broadcasts für „Schlag die Gesellschafter“ und „Systemprompt hacken“.
// Rollen:  regie (Admin-Token) · show (TV- oder Admin-Token) · team (Team-Token, Handy im Prompt-Spiel)

export const SHOW_ROLES = new Set(['regie', 'show', 'team']);

export function attachShow({ app, io, game, show, hack, llm, save, baseUrl, qr, guard }) {
  app.get('/regie/:token', guard((t) => t === game.adminToken, 'regie.html'));
  app.get('/show/:token', guard((t) => t === game.tvToken || t === game.adminToken, 'show.html'));
  app.get('/h/:token', guard((t) => !!show.teamByToken(t), 'hack.html'));

  /** Darf diese Verbindung rein? `null` heißt: keine Show-Rolle, das entscheidet der T9-Teil. */
  function authorize(role, token) {
    if (!SHOW_ROLES.has(role)) return null;
    if (role === 'regie') return token === game.adminToken;
    if (role === 'show') return token === game.tvToken || token === game.adminToken;
    return !!show.teamByToken(token);
  }

  const connected = new Map(); // teamId → offene Handys

  async function teamLinks() {
    const base = baseUrl();
    return Promise.all(
      show.teams.map(async (t) => {
        const url = `${base}/h/${t.token}`;
        return { id: t.id, url, qr: await qr(url) };
      }),
    );
  }

  function common(now) {
    return {
      ...show.publicState(now),
      hack: hack.publicState(now),
      phones: Object.fromEntries(show.teams.map((t) => [t.id, connected.get(t.id) ?? 0])),
      llm: llm.info,
    };
  }

  async function showState() {
    // QR-Codes nur, solange im Prompt-Spiel niemand tippt.
    const links = show.screen === 'hack' && !hack.busy ? await teamLinks() : [];
    return { ...common(Date.now()), links };
  }

  async function regieState() {
    const base = baseUrl();
    return {
      ...common(Date.now()),
      links: await teamLinks(),
      hackConfig: hack.toJSON(),
      urls: {
        show: `${base}/show/${game.tvToken}`,
        t9Admin: `${base}/admin/${game.adminToken}`,
      },
    };
  }

  function teamState(teamId) {
    const t = show.team(teamId);
    return { ...hack.teamState(teamId, Date.now()), team: t && { id: t.id, name: t.name }, llm: llm.info };
  }

  async function broadcast() {
    io.to('regie').emit('show', await regieState());
    io.to('show').emit('show', await showState());
    for (const t of show.teams) io.to(`team:${t.id}`).emit('team', teamState(t.id));
  }

  setInterval(() => {
    if (hack.tick(Date.now())) broadcast();
  }, 100);

  /** Prompt an die KI schicken; die Antwort landet in der Runde, auch wenn sie inzwischen vorbei ist. */
  async function ask(teamId, attempt) {
    let result;
    try {
      result = { answer: await llm.ask(hack.system(), attempt.prompt) };
    } catch (err) {
      result = { error: err.message };
    }
    hack.resolve(teamId, attempt.id, result, Date.now());
    broadcast();
  }

  io.on('connection', async (socket) => {
    const { role, token } = socket.handshake.auth ?? {};
    if (!SHOW_ROLES.has(role)) return;

    if (role === 'show') {
      socket.join('show');
      socket.emit('show', await showState());
      return;
    }

    if (role === 'team') {
      const teamId = show.teamByToken(token).id;
      socket.join(`team:${teamId}`);
      connected.set(teamId, (connected.get(teamId) ?? 0) + 1);
      socket.emit('team', teamState(teamId));
      broadcast();

      socket.on('draft', (text) => {
        if (hack.draft(teamId, text)) io.to(['show', 'regie']).emit('draft', { teamId, text: hack.round.teams[teamId].draft });
      });
      socket.on('submit', (prompt, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          const attempt = hack.submit(teamId, prompt, Date.now());
          reply({ ok: true });
          broadcast();
          ask(teamId, attempt);
        } catch (err) {
          reply({ ok: false, error: err.message });
        }
      });
      socket.on('disconnect', () => {
        connected.set(teamId, Math.max(0, (connected.get(teamId) ?? 1) - 1));
        broadcast();
      });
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
          case 'startGame': {
            const g = show.startGame(cmd.id);
            // Spiele mit eigener App zeigen nach der Einleitung ihre eigene Ansicht; die schaltet die Regie.
            if (g.app === 'hack' && hack.phase === 'finished') hack.reset();
            break;
          }
          case 'resetGame':
            show.resetGame(cmd.id);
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
            if (hack.busy) throw new Error('Während einer Prompt-Runde nicht möglich');
            show.removeTeam(cmd.id);
            for (const s of await io.in(`team:${cmd.id}`).fetchSockets()) s.disconnect(true);
            break;
          case 'renameTeam':
            show.renameTeam(cmd.id, cmd.name);
            break;
          case 'setGesellschafter':
            show.setGesellschafter(cmd.id);
            break;
          case 'newTeamToken':
            show.newTeamToken(cmd.id);
            for (const s of await io.in(`team:${cmd.id}`).fetchSockets()) s.disconnect(true);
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
          case 'hackConfig':
            hack.configure(cmd);
            break;
          case 'hackStart':
            if (!llm.info.ready) throw new Error(llm.info.hint ?? 'Keine KI angebunden');
            hack.start(
              show.teams.map((t) => t.id),
              now,
            );
            show.setScreen('hack');
            break;
          case 'hackEnd':
            hack.finish(now);
            break;
          case 'hackReset':
            hack.reset();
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
