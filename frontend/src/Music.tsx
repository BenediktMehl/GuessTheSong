import { useEffect, useState } from 'react';
import type { Game } from './game/model';

const client = import.meta.env.SPOTIFY_CLIENT_ID;
const redirect = location.origin + location.pathname;
const key = 'gms-spotify';
const base64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));

async function login() {
  const verifier = random();
  const state = random();
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(`${key}-login`, JSON.stringify({ verifier, state, hash: location.hash }));
  location.assign(
    'https://accounts.spotify.com/authorize?' +
      new URLSearchParams({
        response_type: 'code',
        client_id: client || '',
        scope: 'user-read-playback-state user-modify-playback-state',
        redirect_uri: redirect,
        state,
        code_challenge_method: 'S256',
        code_challenge: base64(new Uint8Array(challenge)),
      })
  );
}

async function token(params: Record<string, string>) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    body: new URLSearchParams({ ...params, client_id: client || '' }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error('Spotify bitte erneut verbinden.');
  const result = await res.json();
  sessionStorage.setItem(
    key,
    JSON.stringify({
      access: result.access_token,
      refresh: result.refresh_token || params.refresh_token,
      until: Date.now() + result.expires_in * 1000,
    })
  );
}

export async function callback() {
  const params = new URLSearchParams(location.search);
  if (!params.has('state')) return;
  const auth = JSON.parse(sessionStorage.getItem(`${key}-login`) || 'null');
  if (!auth || auth.state !== params.get('state')) return;
  history.replaceState(null, '', redirect + auth.hash);
  sessionStorage.removeItem(`${key}-login`);
  try {
    if (!params.get('code')) throw Error();
    await token({
      grant_type: 'authorization_code',
      code: params.get('code') || '',
      redirect_uri: redirect,
      code_verifier: auth.verifier,
    });
  } catch {
    sessionStorage.setItem(
      `${key}-error`,
      'Anmeldung fehlgeschlagen. Du kannst die Musik selbst steuern.'
    );
  }
}

async function request(command: string, method = 'PUT') {
  let auth = JSON.parse(sessionStorage.getItem(key) || 'null');
  if (!auth) throw Error('Bitte Spotify verbinden.');
  if (auth.until < Date.now() + 30000) {
    await token({ grant_type: 'refresh_token', refresh_token: auth.refresh });
    auth = JSON.parse(sessionStorage.getItem(key) || 'null');
  }
  const res = await fetch(`https://api.spotify.com/v1/me/player${command}`, {
    method,
    headers: { Authorization: `Bearer ${auth.access}` },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw Error('Öffne Spotify auf dem Wiedergabegerät und starte eine Playlist.');
  return res;
}

let pending = Promise.resolve();
export function Music({ game }: { game: Game }) {
  const [active, setActive] = useState(() => !!sessionStorage.getItem(key));
  const [info, setInfo] = useState(() => sessionStorage.getItem(`${key}-error`) || '');
  const [track, setTrack] = useState('');
  const playing = game.phase === 'play' && !game.queue.length;
  const round = game.round;
  const phase = game.phase;
  useEffect(() => {
    if (!active || phase === 'lobby') return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      setInfo('');
      const marker = `${location.hash}/${round}`;
      if (phase === 'play' && sessionStorage.getItem(`${key}-round`) !== marker) {
        if (round > 1) await request('/next', 'POST');
        sessionStorage.setItem(`${key}-round`, marker);
      }
      await request(playing ? '/play' : '/pause');
      if (!playing) {
        const res = await request('', 'GET');
        if (res.status === 200) {
          const { item } = await res.json();
          if (item && !cancelled)
            setTrack(
              `${item.name} · ${item.artists.map((a: { name: string }) => a.name).join(', ')}`
            );
        }
      } else setTrack('');
    };
    pending = pending.then(run).catch(() => {
      if (!cancelled)
        setInfo('Spotify reagiert nicht. Musik bitte manuell steuern oder Spotify neu verbinden.');
    });
    return () => {
      cancelled = true;
    };
  }, [active, playing, round, phase]);
  if (!client) return null;
  return (
    <section className="music">
      {active ? (
        <>
          <strong>Spotify · {track || 'verbunden'}</strong>
          <button
            type="button"
            className="text"
            onClick={() => {
              sessionStorage.removeItem(key);
              setActive(false);
              setInfo('');
            }}
          >
            Trennen
          </button>
        </>
      ) : (
        phase === 'lobby' && (
          <details>
            <summary>Spotify steuern</summary>
            <p>
              Starte deine Playlist in Spotify Premium und pausiere den ersten Song. Der Host
              steuert dieses Gerät automatisch.
            </p>
            <button
              type="button"
              onClick={() => login().catch(() => setInfo('Browser-Speicher für Spotify erlauben.'))}
            >
              Spotify verbinden
            </button>
          </details>
        )
      )}
      {info && <output>{info}</output>}
    </section>
  );
}
