import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Action, avatars, cleanName, type Game, type Player } from './game/model';

import { previewSound, saveSound, selectedSound, stopPreview } from './game/player/buzzerSound';
import { sounds } from './utils/buzzerSounds';

type Props = { game: Game; act: (action: Action) => void };

export function Menu({ game, me, act, children }: Props & { me?: Player; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (game.phase === 'end') dialog.current?.close();
  }, [game.phase]);
  return (
    <>
      <button
        className="gear"
        type="button"
        aria-label="Einstellungen"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="25"
          height="25"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path
            d="M10 2h4l.6 2.6 2 .9 2.4-1.3 2.8 2.8-1.3 2.4.9 2L24 12v4l-2.6.6-.9 2 1.3 2.4-2.8 2.8-2.4-1.3-2 .9L14 26h-4l-.6-2.6-2-.9L5 23.8 2.2 21l1.3-2.4-.9-2L0 16v-4l2.6-.6.9-2L2.2 7 5 4.2l2.4 1.3 2-.9Z"
            transform="translate(2 .33) scale(.8333)"
          />
          <circle cx="12" cy="12" r="3.6" />
        </svg>
      </button>
      <dialog ref={dialog} aria-label="Einstellungen" onClose={() => setOpen(false)}>
        <div className="menu-heading">
          <h3>Einstellungen</h3>
          <button className="text" type="button" onClick={() => dialog.current?.close()}>
            Schließen
          </button>
        </div>
        {open && (
          <>
            <details>
              <summary>Mitspieler einladen</summary>
              {children}
            </details>
            {me ? (
              <Profile game={game} me={me} act={act} />
            ) : (
              game.phase !== 'end' && <Settings game={game} act={act} />
            )}
          </>
        )}
      </dialog>
    </>
  );
}

function Profile({ game, me, act }: Props & { me: Player }) {
  const [sound, setSound] = useState(selectedSound);
  useEffect(() => stopPreview, []);
  const [name, setName] = useState(me.name);
  const [avatar, setAvatar] = useState(me.avatar ?? avatars[0]);
  const lastValidName = useRef(me.name);
  function nameError(input: string) {
    const clean = cleanName(input);
    if (!clean) return 'Bitte gib einen Namen ein.';
    if (game.players.some((p) => p.id !== me.id && p.name.toLowerCase() === clean.toLowerCase()))
      return 'Name schon vergeben.';
  }
  const error = nameError(name);
  return (
    <section className="profile-settings">
      <h3>Dein Profil</h3>
      <input
        aria-label="Dein Name"
        value={name}
        maxLength={20}
        aria-invalid={!!error}
        onChange={(e) => {
          const value = e.target.value;
          setName(value);
          if (nameError(value)) return;
          lastValidName.current = cleanName(value);
          act({ type: 'profile', id: me.id, name: lastValidName.current, avatar });
        }}
      />
      {error && <output>{error}</output>}
      <div className="avatars">
        {avatars.map((icon) => (
          <button
            type="button"
            key={icon}
            aria-pressed={avatar === icon}
            onClick={() => {
              setAvatar(icon);
              act({ type: 'profile', id: me.id, name: lastValidName.current, avatar: icon });
            }}
          >
            {icon}
          </button>
        ))}
      </div>
      {sounds.length > 0 && (
        <>
          <label htmlFor="sound">Buzzerton</label>
          <div className="sound-picker">
            <select
              id="sound"
              value={sound}
              onChange={(e) => {
                stopPreview();
                saveSound(e.target.value);
                setSound(e.target.value);
              }}
            >
              <option value="">Zufällig</option>
              {sounds.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => previewSound(sound)}>
              Anhören
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function targetPoints(value: string) {
  if (!value) return undefined;
  const points = Number(value.replace(',', '.'));
  return /^\d*(?:[.,]\d+)?$/.test(value) && points > 0 && Number.isSafeInteger(points * 2)
    ? points
    : null;
}

function Settings({ game, act }: Props) {
  const [value, setValue] = useState(String(game.target ?? ''));
  const points = targetPoints(value);
  function reached(target: number) {
    return game.players.some((p) => p.points >= target);
  }
  return (
    <>
      <h3>Punkteziel</h3>
      <input
        inputMode="decimal"
        aria-label="Punkteziel"
        placeholder="Kein Limit"
        value={value}
        aria-invalid={points === null}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          const target = targetPoints(next);
          if (target === null || (target && reached(target))) return;
          act({ type: 'target', points: target });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          // Wait for the complete number before offering to end a running game.
          if (!points || !reached(points)) return;
          if (confirm('Ziel bereits erreicht. Spiel jetzt beenden?'))
            act({ type: 'target', points });
          else setValue(String(game.target ?? ''));
        }}
      />
      {points === null && <output>Gib ganze oder halbe Punkte ab 0,5 ein.</output>}
      <p>Wer das Ziel erreicht, gewinnt sofort. Lass das Feld für ein Spiel ohne Limit leer.</p>
    </>
  );
}

export function Solution({ game, act }: Props) {
  const [title, setTitle] = useState('');
  const [artists, setArtists] = useState('');
  return (
    <details>
      <summary>Song manuell auflösen</summary>
      <form
        className="solution"
        onSubmit={(event) => {
          event.preventDefault();
          act({
            type: 'reveal',
            sequence: game.sequence,
            song: `${title.trim()} · ${artists.trim()}`,
          });
        }}
      >
        <input
          aria-label="Songtitel"
          placeholder="Songtitel"
          maxLength={160}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          aria-label="Interpreten"
          placeholder="Interpreten"
          maxLength={200}
          value={artists}
          onChange={(e) => setArtists(e.target.value)}
        />
        <button disabled={!title.trim() || !artists.trim()} type="submit">
          Allen zeigen
        </button>
      </form>
    </details>
  );
}
