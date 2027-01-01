import { useRef, useState } from 'react';
import { type Action, avatars, cleanName, type Game, type Player } from './game/model';

type Props = { game: Game; act: (action: Action) => void };

export function Profile({ game, me, act }: Props & { me: Player }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(me.name);
  const [avatar, setAvatar] = useState(me.avatar ?? avatars[0]);
  const clean = cleanName(name);
  const taken = game.players.some(
    (p) => p.id !== me.id && p.name.toLowerCase() === clean.toLowerCase()
  );
  return (
    <>
      <button
        className="text profile"
        type="button"
        aria-label="Profil ändern"
        onClick={() => {
          setName(me.name);
          setAvatar(me.avatar ?? avatars[0]);
          dialog.current?.showModal();
        }}
      >
        <span>
          {me.avatar} {me.name}
        </span>{' '}
        ✎
      </button>
      <dialog ref={dialog} aria-label="Profil ändern">
        <form
          method="dialog"
          onSubmit={() => act({ type: 'profile', id: me.id, name: clean, avatar })}
        >
          <h2>Dein Profil</h2>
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
          <button type="submit" disabled={!clean || taken}>
            Speichern
          </button>
          <button className="text" type="button" onClick={() => dialog.current?.close()}>
            Abbrechen
          </button>
        </form>
      </dialog>
    </>
  );
}

export function Settings({ game, act }: Props) {
  const [value, setValue] = useState(String(game.target ?? ''));
  const details = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={details}>
      <summary>
        Spieleinstellungen ·{' '}
        {game.target ? `Ziel ${String(game.target).replace('.', ',')}` : 'Kein Punkteziel'}
      </summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const points = value ? Number(value) : undefined;
          if (
            points &&
            game.players.some((p) => p.points >= points) &&
            !confirm('Ziel bereits erreicht. Spiel jetzt beenden?')
          )
            return;
          act({ type: 'target', points });
          if (details.current) details.current.open = false;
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
    </details>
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
