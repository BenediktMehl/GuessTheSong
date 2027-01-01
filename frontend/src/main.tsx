import '@fontsource-variable/archivo/index.css';
import '@fontsource-variable/manrope/index.css';
import './index.css';
import app from '@app-config';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Menu, Solution } from './Controls';
import type { Action, Game, Player } from './game/model';
import { cleanName } from './game/model';
import { openTable, type Session, type View } from './game/network';
import { initializeBuzzerSound, playBuzzerSound } from './game/player/buzzerSound';
import { randomKey, read, save, validCode, volatile } from './game/storage';
import { Music } from './Music';
import { callback } from './spotify';

const base = location.origin + location.pathname;
function go(hash = '') {
  history.pushState(null, '', base + hash);
  renderRoute();
}
function route() {
  const [role, code] = location.hash.slice(1).split('/');
  if (!code || !validCode(code)) return;
  if (role === 'host' && read(`host:${code}`)) return { code };
  if (role === 'join') return { code, name: read(`name:${code}`) || '' };
}
function Vinyl() {
  return (
    <svg className="record" viewBox="0 0 320 210" role="img" aria-label="Schallplatte mit Tonarm">
      <circle cx="153" cy="106" r="95" fill="currentColor" />
      {[55, 60, 65, 75, 80, 85].map((r) => (
        <circle key={r} cx="153" cy="106" r={r} fill="none" stroke="#48465d" strokeWidth="1.6" />
      ))}
      <path
        d="M66 81 A90 90 0 0 1 101 32 L128 68 A45 45 0 0 0 110 94Z M240 131 A90 90 0 0 1 205 180 L178 144 A45 45 0 0 0 196 118Z"
        fill="#ffffff20"
      />
      <circle cx="153" cy="106" r="42" fill="#ff704e" />
      <circle
        cx="153"
        cy="106"
        r="32"
        fill="none"
        stroke="currentColor"
        strokeDasharray="2 4"
        strokeWidth="4"
      />
      <circle cx="153" cy="106" r="8" fill="#fff9ed" stroke="currentColor" strokeWidth="4" />
      <path d="M277 50L261 123L225 154" stroke="currentColor" strokeWidth="18" fill="none" />
      <path d="M277 50L261 123L225 154" stroke="#fffbef" strokeWidth="10" fill="none" />
      <g fill="#e1ff66" stroke="currentColor" strokeWidth="5">
        <circle cx="277" cy="50" r="16" />
        <rect x="203" y="144" rx="4" width="38" height="22" transform="rotate(-40 222 155)" />
        <path d="M42 25L48 45L67 51L48 57L42 77L36 57L17 51L36 45Z" />
      </g>
      <path
        d="M26 133l20 -6 M40 162l17 -14 M61 182l10 -19"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="7"
      />
    </svg>
  );
}

function Home({ join, notice }: { join: string; notice?: string }) {
  const [code, setCode] = useState(join);
  const [name, setName] = useState(read('name') || '');
  const last = read('last');
  const host = read('lastHost');
  return (
    <main className="home">
      <Vinyl />
      {notice && <output className="notice">{notice}</output>}
      <h1>{join ? 'Spiel mit!' : app.displayName}</h1>
      <p>{join ? `Tisch ${join}` : 'Ein Song. Ein Buzzer. Wer weiß es zuerst?'}</p>
      {!join && (
        <>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const code = randomKey(8);
              save(`host:${code}`, '{}');
              save('lastHost', code);
              go(`#host/${code}`);
            }}
          >
            Tisch eröffnen <span>↗</span>
          </button>
          {host && (
            <button type="button" className="text" onClick={() => go(`#host/${host}`)}>
              Tisch {host} fortsetzen
            </button>
          )}
          <div className="divider">oder mitspielen</div>
        </>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (join) {
            save(`name:${code}`, cleanName(name));
            renderRoute();
          } else go(`#join/${code}`);
        }}
      >
        {join ? (
          <input
            aria-label="Dein Name"
            placeholder="Dein Name"
            autoComplete="nickname"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        ) : (
          <input
            aria-label="Tischcode"
            placeholder="Tischcode"
            autoCapitalize="characters"
            autoComplete="off"
            value={code}
            onChange={(e) =>
              setCode(
                e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 8)
              )
            }
          />
        )}
        <button type="submit" disabled={join ? !cleanName(name) : !validCode(code)}>
          {join ? 'Mitspielen' : 'Beitreten'}
        </button>
      </form>
      {join ? (
        <button type="button" className="text" onClick={() => go()}>
          Zur Startseite
        </button>
      ) : (
        last && (
          <button type="button" className="text" onClick={() => go(`#join/${last}`)}>
            Zurück an Tisch {last}
          </button>
        )
      )}
    </main>
  );
}

function Invite({ code }: { code: string }) {
  const url = `${base}#join/${code}`;
  const [copied, setCopied] = useState('');
  return (
    <div className="invite">
      <QRCodeSVG value={url} size={208} level="M" marginSize={4} title="QR-Code zum Mitspielen" />
      <h2>{code}</h2>
      <p>QR-Code scannen oder Tischcode eingeben.</p>
      <button
        className="text"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied('Link kopiert ✓');
          } catch {
            setCopied(url);
          }
        }}
      >
        {copied || 'Einladungslink kopieren'}
      </button>
    </div>
  );
}
const labels = { wrong: 'Falsch', pass: 'Gepasst', partial: 'Teilrichtig', right: 'Richtig' };
function Scores({ game, id }: { game: Game; id?: string }) {
  const players = [...game.players].sort((a, b) => b.points - a.points);
  const online = players.filter((p) => p.online).length;
  return (
    <section className="scores">
      <h3>
        {game.phase === 'lobby' ? 'Am Tisch' : 'Punktestand'}{' '}
        <small>
          {online} online
          {game.target && (id || game.phase === 'lobby')
            ? ` · Ziel ${String(game.target).replace('.', ',')}`
            : ''}
        </small>
      </h3>
      {players.length === 0 && <p>Warte auf den ersten Mitspieler …</p>}
      {players.map((p) => {
        const pos = game.queue.indexOf(p.id);
        return (
          <div key={p.id} className={pos === 0 ? 'row current' : 'row'}>
            <strong>
              {p.avatar} {p.name}
              {p.id === id ? ' (du)' : ''}
            </strong>
            <small>
              {!p.online
                ? 'Offline'
                : pos === 0
                  ? 'Rät gerade'
                  : pos > 0
                    ? `Platz ${pos + 1}`
                    : p.answer
                      ? labels[p.answer]
                      : ''}
            </small>
            <b>{String(p.points).replace('.', ',')}</b>
          </div>
        );
      })}
    </section>
  );
}

function Podium({ players }: { players: Player[] }) {
  const ranked = [...players].sort((a, b) => b.points - a.points);
  return (
    <ol className="podium" aria-label="Siegertreppchen">
      {ranked.slice(0, 3).map((player, index) => {
        if (ranked[index - 1]?.points === player.points) return null;
        const tied = ranked.filter((p) => p.points === player.points);
        return (
          <li key={player.id} value={index + 1} className={`place-${index + 1}`}>
            {tied.map((p) => (
              <div key={p.id}>
                <span aria-hidden="true">{p.avatar}</span>
                {p.name}
              </div>
            ))}
            <b>
              <small>Platz {index + 1}</small>
              {String(player.points).replace('.', ',')} P.
            </b>
          </li>
        );
      })}
    </ol>
  );
}

type Act = (action: Action) => void;
function Round({ game, me, act }: { game: Game; me?: Player; act: Act }) {
  const { players, queue, phase } = game;
  const current = players.find((p) => p.id === queue[0]);
  const next = players.find((p) => p.id === queue[1]);
  const pos = me ? queue.indexOf(me.id) : -1;
  const [muted, setMuted] = useState(read('mute') === 'yes');
  function buzz() {
    if (!me) return;
    if (!muted) playBuzzerSound();
    act({ type: 'buzz', id: me.id });
  }
  const title =
    pos === 0
      ? 'Du darfst jetzt raten!'
      : current
        ? `${current.name} rät gerade`
        : me?.answer
          ? 'Du hast schon geraten'
          : me
            ? 'Kennst du den Song?'
            : 'Jetzt buzzern!';
  if (phase === 'lobby')
    return me ? (
      <>
        <h1>Du bist dabei!</h1>
        <p>Warte, bis der Host das Spiel startet.</p>
      </>
    ) : null;
  if (phase === 'result' || phase === 'end') {
    const winner =
      players.find((p) => p.answer === 'right') || players.find((p) => p.answer === 'partial');
    const best = Math.max(...players.map((p) => p.points));
    const top = players.filter((p) => p.points === best);
    const leaders = top.map((p) => p.name).join(' & ');
    return (
      <>
        {phase === 'end' ? (
          <section className="champion" aria-live="polite">
            <div className="trophy" aria-hidden="true">
              🏆
            </div>
            <strong>
              {top.length > 1
                ? 'Gemeinsamer Sieg'
                : top[0] === me
                  ? 'Du hast gewonnen!'
                  : 'Gewonnen hat'}
            </strong>
            <h1>{leaders}</h1>
            <p>
              {String(best).replace('.', ',')} {best === 1 ? 'Punkt' : 'Punkte'}
            </p>
            <Podium players={players} />
          </section>
        ) : (
          <>
            <h1>
              {winner
                ? (winner === me ? 'Du' : winner.name) +
                  ' +' +
                  (winner.answer === 'right' ? '1' : '0,5')
                : 'Keine Punkte'}
            </h1>
            <p>{me ? 'Warte auf den nächsten Song.' : 'Runde beendet.'}</p>
          </>
        )}
        {game.song ? (
          <h2 className="song">{game.song}</h2>
        ) : (
          !me && <Solution game={game} act={act} />
        )}
        {!me &&
          (phase === 'end' ? (
            <button type="button" onClick={() => act({ type: 'reset' })}>
              Neues Spiel
            </button>
          ) : (
            <button
              className="primary"
              type="button"
              disabled={!players.some((p) => p.online)}
              onClick={() => act({ type: 'start' })}
            >
              Nächster Song →
            </button>
          ))}
      </>
    );
  }
  return (
    <>
      <div
        className={me && pos === -1 && !me.answer ? 'prompt' : undefined}
        aria-live="polite"
        aria-atomic="true"
      >
        <h1>{me?.answer && !current ? labels[me.answer] : title}</h1>

        <p className="hint">
          {current && !current.online
            ? 'Verbindung verloren. Platz kurz reserviert …'
            : pos === 0
              ? 'Sag deine Antwort laut am Tisch.'
              : pos === 1
                ? 'Du darfst als Nächstes raten!'
                : pos > 1
                  ? `Du wartest auf Platz ${pos + 1}`
                  : me?.answer
                    ? `${labels[me.answer]} · Warte auf die Auflösung.`
                    : next
                      ? `Als Nächstes rät ${next.name}`
                      : current
                        ? me
                          ? 'Du kannst dich noch einreihen.'
                          : 'Bewerte die Antwort.'
                        : me
                          ? 'Drück den Buzzer, sobald du es weißt.'
                          : 'Musik starten und auf den ersten Buzzer warten.'}
        </p>
      </div>
      {me ? (
        pos === -1 &&
        !me.answer && (
          <>
            <button
              type="button"
              className="buzz"
              onPointerDown={(event) => {
                if (event.isPrimary && event.button === 0) buzz();
              }}
              onClick={(event) => {
                // Keyboard and assistive activation have no preceding pointer press.
                if (event.detail === 0) buzz();
              }}
            >
              {current ? <span>Auch buzzern</span> : 'BUZZ!'}
            </button>
            <div className="actions">
              <button
                type="button"
                className="text"
                onClick={() => act({ type: 'pass', id: me.id })}
              >
                Ich passe
              </button>
              <button
                type="button"
                className="text"
                onClick={() => {
                  save('mute', muted ? 'no' : 'yes');
                  setMuted(!muted);
                }}
              >
                Ton {muted ? 'aus' : 'an'}
              </button>
            </div>
          </>
        )
      ) : (
        <>
          {current && (
            <div className="judge" key={current.id}>
              <button
                type="button"
                className="primary"
                onClick={() => act({ type: 'right', id: current.id })}
              >
                ✓ Richtig
              </button>
              <button
                type="button"
                disabled={players.some((p) => p.answer === 'partial')}
                onClick={() => act({ type: 'partial', id: current.id })}
              >
                Teilrichtig
              </button>
              <button type="button" onClick={() => act({ type: 'wrong', id: current.id })}>
                Falsch
              </button>
            </div>
          )}
          <button type="button" className="text" onClick={() => act({ type: 'skip' })}>
            Runde auflösen
          </button>
        </>
      )}
    </>
  );
}
function Table({ session }: { session: Session }) {
  const { code, name } = session;
  const [view, setView] = useState<View>({ status: 'Verbinde …', ready: false });
  const table = useRef<ReturnType<typeof openTable>>(undefined);
  useEffect(() => {
    table.current = openTable(session, setView);
    if (name) initializeBuzzerSound();
    return () => table.current?.dispose();
  }, [session, name]);
  const act: Act = (action) => table.current?.act(action);
  const { game, id, ready, status } = view;
  const me = game?.players.find((p) => p.id === id);
  const pos = id ? game?.queue.indexOf(id) : -1;
  const focusKey = [game?.phase, id ? undefined : game?.queue[0], pos].join('/');
  const previous = useRef(focusKey);
  useEffect(() => {
    if (previous.current !== focusKey) {
      previous.current = focusKey;
      window.scrollTo(0, 0);
    }
  }, [focusKey]);
  useEffect(() => {
    if (name || !navigator.wakeLock) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    async function keepAwake() {
      if (document.hidden) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!active) await next.release();
        else lock = next;
      } catch {
        /* Mobile power saving can deny wake locks. */
      }
    }
    void keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', keepAwake);
      void lock?.release();
    };
  }, [name]);
  const theme = !game
    ? ''
    : game.phase === 'end'
      ? 'finale'
      : game.phase === 'result'
        ? 'result'
        : pos === 0
          ? 'mine'
          : pos === 1
            ? 'next'
            : game.queue.length
              ? 'other'
              : game.phase === 'play'
                ? 'live'
                : '';
  return (
    <main className={theme}>
      <header>
        {game ? (
          <Menu game={game} me={me} act={act}>
            <Invite code={code} />
          </Menu>
        ) : (
          <span />
        )}
        <b>{game && game.phase !== 'lobby' ? `Runde ${game.round}` : code}</b>
        <button
          type="button"
          className="text"
          onClick={() => {
            if (name && id) act({ type: 'offline', id });
            go();
          }}
        >
          {name ? 'Verlassen' : 'Startseite'}
        </button>
      </header>
      {volatile && <p>Speichern blockiert. Beim Neuladen geht dein Platz verloren.</p>}
      {status && <output className="notice">{status}</output>}
      {view.rejected && (
        <button
          type="button"
          onClick={() => {
            save(`name:${code}`, '');
            renderRoute();
          }}
        >
          Namen ändern
        </button>
      )}
      {!game && !view.rejected && (
        <>
          <h2>Tisch {code}</h2>
          <p>Host-Tab offen lassen. Bei Problemen dasselbe WLAN verwenden und Tischcode prüfen.</p>
          <button type="button" onClick={() => location.reload()}>
            Erneut verbinden
          </button>
        </>
      )}
      {game && (
        <>
          {!name && game.phase === 'lobby' && (
            <>
              <h1>Dein Tisch</h1>
              {ready && <p>Über das Zahnrad oben links kannst du Mitspieler einladen.</p>}
            </>
          )}
          <Round game={game} me={me} act={act} />
          {!name && game.phase !== 'end' && game.phase !== 'lobby' && (
            <button
              type="button"
              className="text"
              onClick={() => {
                if (confirm('Spiel beenden und Endstand anzeigen?')) act({ type: 'end' });
              }}
            >
              Spiel beenden
            </button>
          )}
          {!name && import.meta.env.SPOTIFY_CLIENT_ID && !volatile && (
            <Music game={game} act={act} />
          )}
          {!name && game.phase === 'lobby' && (
            <button
              type="button"
              className="primary"
              disabled={!game.players.some((p) => p.online)}
              onClick={() => act({ type: 'start' })}
            >
              Spiel starten
            </button>
          )}
          <Scores game={game} id={id} />
        </>
      )}
    </main>
  );
}

const root = createRoot(document.getElementById('root') as HTMLElement);
function renderRoute(notice?: string) {
  const session = route();
  window.scrollTo(0, 0);
  root.render(
    session && session.name !== '' ? (
      <Table key={location.hash} session={session} />
    ) : (
      <Home notice={notice} key={location.hash} join={session?.code || ''} />
    )
  );
}
window.addEventListener('popstate', () => renderRoute());
void callback()
  .catch(() => undefined)
  .then(renderRoute);
