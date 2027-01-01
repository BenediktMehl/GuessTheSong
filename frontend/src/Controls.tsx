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
  const clean = cleanName(name);
  const taken = game.players.some(
    (p) => p.id !== me.id && p.name.toLowerCase() === clean.toLowerCase()
  );
  return (
    <form
      method="dialog"
      onSubmit={() => {
        saveSound(sound);
        act({ type: 'profile', id: me.id, name: clean, avatar });
      }}
    >
      <h3>Dein Profil</h3>
      <input
        aria-label="Dein Name"
        value={name}
        maxLength={20}
        onChange={(e) => setName(e.target.value)}
      />
      {taken && <output>Name schon vergeben.</output>}
      <div className="avatars">
        {avatars.map((icon) => (
          <button
            type="button"
            key={icon}
            aria-pressed={avatar === icon}
            onClick={() => setAvatar(icon)}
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
      <button type="submit" disabled={!clean || taken}>
        Speichern
      </button>
    </form>
  );
}

function Settings({ game, act }: Props) {
  const [value, setValue] = useState(String(game.target ?? ''));
  return (
    <>
      <h3>Punkteziel</h3>
      <form
        method="dialog"
        onSubmit={(event) => {
          const points = value ? Number(value) : undefined;
          if (
            points &&
            game.players.some((p) => p.points >= points) &&
            !confirm('Ziel bereits erreicht. Spiel jetzt beenden?')
          ) {
            event.preventDefault();
            return;
          }
          act({ type: 'target', points });
        }}
      >
        <input
          type="number"
          min="0.5"
          step="0.5"
          inputMode="decimal"
          aria-label="Punkteziel"
          placeholder="Punkteziel"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit">Speichern</button>
      </form>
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
