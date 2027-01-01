import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, Game } from './game/model';
import { type Command, Controller, key, login, type Playback } from './spotify';

const time = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

type Sample = Playback & { received: number };
function positionAt(sample: Sample, now: number) {
  return Math.min(
    sample.duration,
    sample.position + (sample.playing ? Math.max(0, now - sample.received) : 0)
  );
}

export function Music({ game, act }: { game: Game; act: (action: Action) => void }) {
  const [active, setActive] = useState(() => !!sessionStorage.getItem(key));
  const [info, setInfo] = useState(() => sessionStorage.getItem(`${key}-error`) || '');
  const [state, setState] = useState<Sample>();
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    if (!state?.playing) return;
    const timer = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, [state?.playing]);
  const [pending, setPending] = useState<'idle' | 'automatic' | 'manual'>('idle');
  const busy = pending !== 'idle';
  const [draft, setDraft] = useState<number>();
  const position = state ? (draft ?? positionAt(state, now)) : 0;
  const [controller] = useState(() => new Controller());
  const version = useRef(0);
  const running = useRef(false);
  const retrySync = useRef(false);
  const { round, phase, sequence } = game;
  const previousSequence = useRef(sequence);
  const playing = phase === 'play' && !game.queue.length;
  const finished = phase === 'result' || phase === 'end';

  const run = useCallback(
    (command: Command, manual = command.type !== 'read' && command.type !== 'sync') => {
      const current = ++version.current;
      const valid = () => current === version.current;

      running.current = true;
      setPending(manual ? 'manual' : command.type === 'sync' ? 'automatic' : 'idle');
      if (manual || command.type === 'sync') {
        setDraft(undefined);
        setInfo('');
      }
      controller
        .run(command, valid)
        .then((result) => {
          if (!valid() || !result) return;
          retrySync.current = false;
          const received = performance.now();
          setNow(received);
          setState((previous) => {
            // Keep the local beat across polls unless playback changed or drift is significant.
            if (
              command.type === 'read' &&
              previous?.playing &&
              result.playing &&
              previous.uri === result.uri &&
              previous.device === result.device &&
              Math.abs(positionAt(previous, received) - result.position) < 1500
            )
              return { ...result, position: previous.position, received: previous.received };
            return { ...result, received };
          });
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
            setPending('idle');
          }
        });
    },
    [controller]
  );

  const sync = useCallback(
    (manual = false) => {
      if (phase === 'lobby') {
        controller.prepareStart(sequence + 1);
        run({ type: 'read' }, manual);
      } else run({ type: 'sync', target: { round, sequence, playing, finished } }, manual);
    },
    [phase, round, sequence, playing, finished, run, controller]
  );

  useEffect(() => {
    if (!active) return;
    // A new sequence follows a host start/next click. Buzzes and retries stay quiet.
    sync(phase === 'play' && previousSequence.current !== sequence);
    previousSequence.current = sequence;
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
  }, [active, sync, run, phase, sequence]);

  const jump = (ms: number) => {
    if (state) run({ type: 'seek', uri: state.uri, ms });
  };
  const last = active ? controller.last : undefined;
  useEffect(() => {
    if (finished && !game.song && last && !last.pending && last.sequence === sequence)
      act({ type: 'reveal', sequence, song: last.title });
  }, [finished, game.song, last, sequence, act]);
  return (
    <section className="music">
      {active ? (
        <div className="player">
          <div className="actions">
            {pending === 'manual' ? (
              <output>Wiedergabe wird abgeglichen …</output>
            ) : (
              <strong className={state ? 'connected' : ''}>
                {state
                  ? `✓ Spotify verbunden · ${state.deviceName}`
                  : info
                    ? 'Spotify · Gerät prüfen'
                    : 'Spotify · Verbinde …'}
              </strong>
            )}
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
          {state && (
            <>
              <h3>{state.title}</h3>
              <label>
                Position · {time(position)} / {time(state.duration)}
                <input
                  type="range"
                  min="0"
                  max={Math.max(0, state.duration - 1000)}
                  step="1000"
                  value={position}
                  disabled={busy || state.disallows.seeking}
                  onChange={(event) => setDraft(event.currentTarget.valueAsNumber)}
                  onPointerUp={(event) => jump(event.currentTarget.valueAsNumber)}
                  onPointerCancel={() => setDraft(undefined)}
                  onKeyUp={(event) => {
                    if (draft !== undefined) jump(event.currentTarget.valueAsNumber);
                  }}
                  onBlur={() => setDraft(undefined)}
                />
              </label>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => run({ type: state.playing ? 'pause' : 'play' })}
              >
                {state.playing ? 'Pause' : 'Abspielen'}
              </button>
              {phase === 'lobby' && (
                <small>
                  Teste die Wiedergabe mit dem Regler. Beim Spielstart läuft der nächste Song.
                </small>
              )}
            </>
          )}
          {finished && last && last.sequence === sequence && !last.pending && (
            <button type="button" disabled={busy} onClick={() => run({ type: 'replay' })}>
              ↻ Letzten Song wiederholen
              <br />
              <small>{last.title}</small>
            </button>
          )}
          {info && (
            <button type="button" onClick={() => sync(true)}>
              Erneut abgleichen
            </button>
          )}
        </div>
      ) : (
        <div className="player">
          <strong>Spotify · Nicht verbunden</strong>
          {phase === 'lobby' && (
            <p>
              Starte eine Playlist in Spotify Premium. Du kannst hier die Wiedergabe testen, bevor
              das Spiel mit dem nächsten Song beginnt.
            </p>
          )}
          <button
            type="button"
            onClick={() => login().catch(() => setInfo('Browser-Speicher für Spotify erlauben.'))}
          >
            Spotify verbinden
          </button>
        </div>
      )}
      {info && <output>{info}</output>}
    </section>
  );
}
