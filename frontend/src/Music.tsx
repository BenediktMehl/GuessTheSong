import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from './game/model';
import { type Command, Controller, key, login, type Playback } from './spotify';

const time = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function Music({ game }: { game: Game }) {
  const [active, setActive] = useState(() => !!sessionStorage.getItem(key));
  const [info, setInfo] = useState(() => sessionStorage.getItem(`${key}-error`) || '');
  const [state, setState] = useState<Playback>();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<number>();
  const [controller] = useState(() => new Controller());
  const version = useRef(0);
  const running = useRef(false);
  const retrySync = useRef(false);
  const { round, phase, sequence } = game;
  const playing = phase === 'play' && !game.queue.length;
  const finished = phase === 'result' || phase === 'end';

  const run = useCallback(
    (command: Command) => {
      const current = ++version.current;
      const valid = () => current === version.current;
      const manual = command.type !== 'read';
      running.current = true;
      if (manual) {
        setBusy(true);
        setDraft(undefined);
        setInfo('');
        setState(undefined);
      }
      controller
        .run(command, valid)
        .then((result) => {
          if (!valid() || !result) return;
          retrySync.current = false;
          setState(result);
          setInfo('');
        })
        .catch((error) => {
          if (!valid()) return;
          retrySync.current = command.type === 'sync';
          setState(undefined);
          setInfo(
            error instanceof Error && error.name === 'Error'
              ? error.message
              : 'Keine Antwort von Spotify. Bitte erneut abgleichen.'
          );
        })
        .finally(() => {
          if (valid()) {
            running.current = false;
            setBusy(false);
          }
        });
    },
    [controller]
  );

  const sync = useCallback(() => {
    if (phase === 'lobby') run({ type: 'read' });
    else run({ type: 'sync', target: { round, sequence, playing, finished } });
  }, [phase, round, sequence, playing, finished, run]);

  useEffect(() => {
    if (!active) return;
    sync();
    function poll() {
      if (document.hidden || running.current) return;
      if (retrySync.current) sync();
      else run({ type: 'read' });
    }
    const timer = setInterval(poll, 5000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      version.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [active, sync, run]);

  const jump = (ms: number, relative = false) => {
    if (state) run({ type: 'seek', uri: state.uri, ms, relative });
  };
  const last = controller.last;
  return (
    <section className="music">
      {active ? (
        <div className="player">
          <div className="actions">
            <strong>Spotify · {state?.deviceName || 'Connect'}</strong>
            <button
              type="button"
              className="text"
              onClick={() => {
                sessionStorage.removeItem(key);
                setActive(false);
                setInfo('');
                setState(undefined);
              }}
            >
              Trennen
            </button>
          </div>
          {busy && <output>Wiedergabe wird abgeglichen …</output>}
          {state && (
            <>
              <h3>{state.title}</h3>
              <label>
                Position · {time(draft ?? state.position)} / {time(state.duration)}
                <input
                  type="range"
                  min="0"
                  max={Math.max(0, state.duration - 1000)}
                  step="1000"
                  value={draft ?? state.position}
                  disabled={state.disallows.seeking}
                  onChange={(event) => setDraft(event.currentTarget.valueAsNumber)}
                  onPointerUp={(event) => jump(event.currentTarget.valueAsNumber)}
                  onPointerCancel={() => setDraft(undefined)}
                  onKeyUp={(event) => {
                    if (draft !== undefined) jump(event.currentTarget.valueAsNumber);
                  }}
                  onBlur={() => setDraft(undefined)}
                />
              </label>
              <div className="transport">
                <button
                  type="button"
                  disabled={state.disallows.seeking}
                  onClick={() => jump(-10000, true)}
                >
                  −10 s
                </button>
                <button
                  type="button"
                  onClick={() => run({ type: state.playing ? 'pause' : 'play' })}
                >
                  {state.playing ? 'Pause' : 'Abspielen'}
                </button>
                <button
                  type="button"
                  disabled={state.disallows.seeking}
                  onClick={() => jump(10000, true)}
                >
                  +10 s
                </button>
              </div>
            </>
          )}
          {finished && last && !last.pending && (
            <button type="button" disabled={busy} onClick={() => run({ type: 'replay' })}>
              ↻ Letzten Song wiederholen
              <br />
              <small>{last.title}</small>
            </button>
          )}
          {info && (
            <button type="button" onClick={sync}>
              Erneut abgleichen
            </button>
          )}
        </div>
      ) : (
        <details>
          <summary>Spotify steuern</summary>
          <p>
            Starte deine Playlist in Spotify Premium und pausiere den ersten Song. Der Host steuert
            dieses Gerät automatisch.
          </p>
          <button
            type="button"
            onClick={() => login().catch(() => setInfo('Browser-Speicher für Spotify erlauben.'))}
          >
            Spotify verbinden
          </button>
        </details>
      )}
      {info && <output>{info}</output>}
    </section>
  );
}
