const client = import.meta.env.SPOTIFY_CLIENT_ID;
const redirect = location.origin + location.pathname;
export const key = 'gms-spotify';
const base64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));

export async function login() {
  const verifier = random();
  const state = random();
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  // Mobile app handoffs can return in a fresh tab. Only the short-lived
  // authorization request is shared. Tokens stay in the receiving tab.
  localStorage.setItem(
    `${key}-login`,
    JSON.stringify({ verifier, state, hash: location.hash, expires: Date.now() + 600000 })
  );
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
  sessionStorage.removeItem(`${key}-error`);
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
  const auth = JSON.parse(localStorage.getItem(`${key}-login`) || 'null');
  if (!auth || auth.state !== params.get('state') || auth.expires < Date.now()) {
    if (params.has('code') || params.has('error')) {
      history.replaceState(null, '', redirect);
      return 'Spotify-Anmeldung abgelaufen oder in einem anderen Browser geöffnet. Öffne den Tisch und verbinde Spotify im selben Browser erneut.';
    }
    return;
  }
  history.replaceState(null, '', redirect + auth.hash);
  localStorage.removeItem(`${key}-login`);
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

class RejectedCommand extends Error {}
let blockedUntil = 0;
const unavailable = 'Öffne Spotify und starte eine Playlist auf deinem Wiedergabegerät.';
async function request(path: string, method = 'GET', body?: unknown) {
  if (Date.now() < blockedUntil)
    throw new RejectedCommand('Spotify braucht eine Pause. Bitte später erneut versuchen.');
  blockedUntil = 0;
  let auth = JSON.parse(sessionStorage.getItem(key) || 'null');
  if (!auth) throw Error('Bitte Spotify verbinden.');
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt || auth.until < Date.now() + 30000) {
      if (!auth.refresh) throw Error('Spotify bitte erneut verbinden.');
      await token({ grant_type: 'refresh_token', refresh_token: auth.refresh });
      auth = JSON.parse(sessionStorage.getItem(key) || 'null');
    }
    const result = await fetch(`https://api.spotify.com/v1/me/player${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${auth.access}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6000),
    });
    if (result.ok) return result;
    if (result.status === 401) continue;
    if (result.status === 429) {
      const seconds = Math.max(1, Number(result.headers.get('Retry-After')) || 30);
      blockedUntil = Date.now() + seconds * 1000;
      throw new RejectedCommand(`Spotify-Limit erreicht. In ${seconds} Sekunden erneut versuchen.`);
    }
    if (result.status === 403)
      throw new RejectedCommand(
        'Steuerung nicht erlaubt. Prüfe Spotify Premium und das aktive Gerät.'
      );
    if (result.status === 404) throw new RejectedCommand(unavailable);
    throw Error('Spotify reagiert nicht. Prüfe die Wiedergabe in der App.');
  }
  throw Error('Spotify bitte erneut verbinden.');
}

export type Playback = {
  device: string;
  deviceName: string;
  uri: string;
  title: string;
  duration: number;
  position: number;
  playing: boolean;
  context?: string;
  disallows: Record<string, boolean>;
};
async function readPlayer(): Promise<Playback> {
  let res = await request('');
  // Connect can briefly report no device while switching tracks.
  if (res.status === 204) {
    await sleep(450);
    res = await request('');
  }
  if (res.status === 204) throw Error(unavailable);
  const { item, device, progress_ms, is_playing, context, actions } = await res.json();
  if (!device?.id || !device.is_active) throw Error(unavailable);
  if (device.is_restricted) throw Error('Spotify erlaubt auf diesem Gerät keine Fernsteuerung.');
  if (
    !item?.uri ||
    !Array.isArray(item.artists) ||
    !item.duration_ms ||
    typeof progress_ms !== 'number'
  )
    throw Error('Kein Song erkannt. Bitte starte einen Titel in Spotify.');
  return {
    device: device.id,
    deviceName: device.name,
    uri: item.uri,
    title: `${item.name} · ${item.artists.map((a: { name: string }) => a.name).join(', ')}`,
    duration: item.duration_ms,
    position: progress_ms,
    playing: is_playing,
    context: context?.uri,
    disallows: actions?.disallows || {},
  };
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function confirm(before: Playback, accept: (after: Playback) => boolean) {
  for (const ms of [200, 400, 750, 1200, 1800]) {
    await sleep(ms);
    const after = await readPlayer();
    if (after.device !== before.device)
      throw Error('Wiedergabegerät gewechselt. Bitte neu abgleichen.');
    if (accept(after)) return after;
  }
  throw Error('Spotify hat den Befehl noch nicht bestätigt. Bitte Wiedergabe prüfen.');
}

async function playing(state: Playback, play: boolean) {
  if (state.playing === play) return state;
  if (state.disallows[play ? 'resuming' : 'pausing'])
    throw Error('Spotify lässt diese Aktion gerade nicht zu.');
  await request(
    `${play ? '/play' : '/pause'}?device_id=${encodeURIComponent(state.device)}`,
    'PUT'
  );
  return confirm(state, (after) => after.playing === play);
}

async function seek(state: Playback, ms: number) {
  if (state.disallows.seeking) throw Error('Spulen ist auf diesem Gerät gesperrt.');
  const pos = Math.max(0, Math.min(state.duration - 1000, Math.round(ms)));
  const start = Date.now();
  await request(
    `/seek?${new URLSearchParams({ device_id: state.device, position_ms: String(pos) })}`,
    'PUT'
  );
  return confirm(
    state,
    (after) =>
      after.uri === state.uri &&
      after.position >= pos - 1200 &&
      after.position <= pos + 1200 + (after.playing ? Date.now() - start : 0)
  );
}

type Target = { round: number; sequence: number; playing: boolean; finished: boolean };
export type Command =
  | { type: 'sync'; target: Target }
  | { type: 'read' | 'pause' | 'play' | 'replay' }
  | { type: 'seek'; ms: number; uri: string };
type RoundRecord = {
  sequence: number;
  uri: string;
  context?: string;
  title: string;
  pending?: boolean;
};

// Each round binds to a confirmed track. Persist the skip intent before POST:
// a timeout or refresh must never cause a second automatic skip.
export class Controller {
  private storageKey = `${key}-track-${location.hash}`;
  private tail = Promise.resolve();
  private startKey = `${this.storageKey}-start`;
  prepareStart(sequence: number) {
    sessionStorage.setItem(this.startKey, String(sequence));
  }
  private record(): RoundRecord | undefined {
    return JSON.parse(sessionStorage.getItem(this.storageKey) || 'null');
  }
  private store(state: Playback, sequence: number, pending = false) {
    const { uri, title, context } = state;
    sessionStorage.setItem(
      this.storageKey,
      JSON.stringify({ sequence, uri, title, context, pending })
    );
  }
  get last() {
    return this.record();
  }
  run(command: Command, valid: () => boolean = () => true) {
    const promise = this.tail.then(async () => {
      if (!valid()) return;
      let state = await readPlayer();
      if (!valid()) return;
      const record = this.record();
      if (command.type === 'sync') {
        const { round, sequence, playing: play, finished } = command.target;
        if (
          !finished &&
          sequence !== record?.sequence &&
          (round === 1
            ? sessionStorage.getItem(this.startKey) === String(sequence)
            : state.uri === record?.uri)
        ) {
          if (state.disallows.skipping_next)
            throw Error('Spotify lässt gerade keinen Titelwechsel zu.');
          const previousUri = state.uri;
          this.store(state, sequence, true);
          try {
            await request(`/next?device_id=${encodeURIComponent(state.device)}`, 'POST');
          } catch (error) {
            // A rejected command is safe to retry. Network timeouts are ambiguous.
            if (error instanceof RejectedCommand) {
              if (record) sessionStorage.setItem(this.storageKey, JSON.stringify(record));
              else sessionStorage.removeItem(this.storageKey);
            }
            throw error;
          }
          state = await confirm(state, (after) => after.uri !== previousUri);
        } else if (record?.pending && record.uri === state.uri) {
          if (!play) await playing(state, false);
          throw Error('Titelwechsel unbestätigt. Prüfe den Song in Spotify und gleiche erneut ab.');
        }
        if (!valid()) return;
        state = await playing(state, play);
        if (!finished || !record || record.pending || record.sequence !== sequence)
          this.store(state, sequence);
      } else if (command.type === 'seek') {
        if (state.uri !== command.uri)
          throw Error('Der Titel hat gewechselt. Bitte neu abgleichen.');
        state = await seek(state, command.ms);
      } else if (command.type === 'replay') {
        if (!record || record.pending) throw Error('Kein bestätigter Song für diese Runde.');
        if (state.uri === record.uri) {
          state = await seek(state, 0);
          if (valid()) state = await playing(state, true);
        } else {
          if (!record.context?.match(/^spotify:(playlist|album):/))
            throw Error('Öffne den letzten Song bitte in Spotify.');
          await request(`/play?device_id=${encodeURIComponent(state.device)}`, 'PUT', {
            context_uri: record.context,
            offset: { uri: record.uri },
            position_ms: 0,
          });
          state = await confirm(state, (after) => after.playing && after.uri === record.uri);
        }
      } else if (command.type !== 'read') state = await playing(state, command.type === 'play');
      if (record?.pending && record.uri === state.uri)
        throw Error('Titelwechsel noch nicht bestätigt.');
      if (record?.pending && command.type === 'read') this.store(state, record.sequence);
      return state;
    });
    this.tail = promise.then(
      () => {},
      () => {}
    );
    return promise;
  }
}
