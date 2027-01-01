import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { type Action, avatars, change, cleanName, type Game } from './model';
import { randomKey, read, restore, save } from './storage';

export type View = { game?: Game; id?: string; status: string; ready: boolean; rejected?: boolean };
export type Session = { code: string; name?: string };
type Update = (view: View) => void;
const relay = import.meta.env.VITE_TEST_TURN;
const options: PeerOptions =
  import.meta.env.VITE_TEST_SIGNAL === 'local'
    ? {
        host: '127.0.0.1',
        port: 9010,
        secure: false,
        config: relay
          ? {
              iceTransportPolicy: 'relay',
              iceServers: [
                {
                  urls: `turn:${relay}:3478`,
                  username: 'test',
                  credential: import.meta.env.VITE_TEST_PASSWORD,
                },
              ],
            }
          : { iceServers: [] },
      }
    : {};
const timeout = 12000;
const room = (code: string) => `gms2-${code}`;

function send(link: DataConnection, message: unknown) {
  if (link.open) {
    try {
      void Promise.resolve(link.send(message)).catch(() => link.close());
    } catch {
      link.close();
    }
  }
}

function host(code: string, update: Update, owner: string) {
  const table = restore(code);
  const links = new Map<string, DataConnection>();
  const lastSeen = new Map<DataConnection, number>();
  const grace = new Map<string, number>();
  for (const id of table.game.queue) grace.set(id, Date.now() + 20000);
  let peer: Peer | undefined;
  let ready = false;
  let status = 'Tisch wird eröffnet …';
  let retry = 0;
  let started = 0;

  function snapshot(id: string, link: DataConnection) {
    send(link, { type: 'state', game: table.game, id });
  }
  function display() {
    update({ game: table.game, status, ready });
  }
  function publish() {
    // A suspended tab may resume after a newer tab took ownership.
    if (read(`tab:${code}:host`) !== owner) return;
    save(`host:${code}`, JSON.stringify(table));
    display();
    for (const [id, link] of links) snapshot(id, link);
  }
  function act(action: Action) {
    const game = change(table.game, action);
    if (game === table.game) return;
    table.game = game;
    publish();
  }

  function accept(link: DataConnection) {
    let id = '';
    lastSeen.set(link, Date.now());
    function drop() {
      lastSeen.delete(link);
      if (links.get(id) !== link) return;
      links.delete(id);
      grace.set(id, Date.now() + 8000);
      act({ type: 'offline', id });
    }
    link.on('close', drop);
    link.on('error', () => {
      drop();
      link.close();
    });
    link.on('data', (data: unknown) => {
      if (!lastSeen.has(link) || !data || typeof data !== 'object' || !('type' in data)) return;
      if (!id) {
        if (
          data.type !== 'join' ||
          !('token' in data) ||
          typeof data.token !== 'string' ||
          !/^[A-Z2-9]{26}$/.test(data.token) ||
          !('name' in data) ||
          typeof data.name !== 'string'
        )
          return;
        const name = cleanName(data.name);
        id = table.seats[data.token];
        if (!id) {
          if (
            !name ||
            table.game.players.some((p) => p.name.toLowerCase() === name.toLowerCase())
          ) {
            send(link, { type: 'rejected' });
            return;
          }
          id = randomKey();
          table.seats[data.token] = id;
          const avatar =
            avatars.find((icon) => !table.game.players.some((p) => p.avatar === icon)) ??
            avatars[table.game.players.length % avatars.length];
          table.game = {
            ...table.game,
            players: [...table.game.players, { id, name, avatar, online: true, points: 0 }],
          };
        }
        const previous = links.get(id);
        links.set(id, link);
        if (previous) {
          send(previous, { type: 'replaced' });
          lastSeen.delete(previous);
          window.setTimeout(() => previous.close(), 500);
        }
        grace.delete(id);
        table.game = change(table.game, { type: 'online', id });
        publish();
      }
      if (links.get(id) !== link) return;
      lastSeen.set(link, Date.now());
      if (
        data.type === 'profile' &&
        'name' in data &&
        typeof data.name === 'string' &&
        'avatar' in data &&
        typeof data.avatar === 'string'
      ) {
        act({ type: 'profile', id, name: data.name, avatar: data.avatar });
      }
      if (data.type === 'ping') send(link, { type: 'pong' });
      if (data.type === 'leave') {
        drop();
        act({ type: 'expire', id });
        link.close();
      }
      if (
        (data.type === 'buzz' || data.type === 'pass') &&
        'round' in data &&
        data.round === table.game.sequence
      ) {
        act({ type: data.type, id });
      }
    });
  }

  function connect() {
    started = Date.now();
    const current = new Peer(room(code), options);
    peer = current;
    current.on('connection', accept);
    current.on('open', () => {
      if (peer !== current) return;
      status = '';
      ready = true;
      display();
    });
    function lost() {
      if (peer !== current) return;
      status = 'Neue Beitritte gerade nicht möglich. Verbinde erneut …';
      ready = false;
      retry = Date.now() + 3000;
      display();
    }
    current.on('disconnected', lost);
    current.on('error', (error) => {
      if (current.disconnected || current.destroyed || error.type === 'unavailable-id') {
        lost();
        if (error.type === 'unavailable-id') {
          status = 'Tischcode noch belegt. Neuer Versuch läuft …';
          display();
        }
      }
    });
  }
  function tick() {
    const now = Date.now();
    for (const [link, time] of lastSeen) {
      if (now - time > timeout) {
        link.close();
        lastSeen.delete(link);
      }
    }
    for (const [id, until] of grace) {
      if (until <= now) {
        grace.delete(id);
        act({ type: 'expire', id });
      }
    }
    if (!ready && now >= retry && peer) {
      if (peer.destroyed) connect();
      else if (peer.disconnected) {
        started = now;
        peer.reconnect();
      } else if (now - started > 15000) {
        if (!links.size) {
          peer.destroy();
          connect();
        }
        status = 'Signaldienst nicht erreichbar. Internet prüfen …';
        display();
      }
    }
  }
  publish();
  connect();
  return {
    act,
    tick,
    stop: () => {
      const old = peer;
      peer = undefined;
      links.clear();
      lastSeen.clear();
      old?.destroy();
    },
  };
}

function guest(code: string, name: string, update: Update) {
  const token = read(`seat:${code}`) || randomKey();
  save(`seat:${code}`, token);
  let peer: Peer | undefined;
  let link: DataConnection | undefined;
  let last = 0;
  let retry = 0;
  let attempts = 0;
  let game: Game | undefined;
  let id = '';
  let halted = false;

  function stop() {
    const old = peer;
    link = undefined;
    peer = undefined;
    game = undefined;
    old?.destroy();
  }
  function reconnect() {
    stop();
    retry = Date.now() + Math.min(5000, 500 * 2 ** Math.min(4, attempts++));
    update({ status: 'Host nicht erreichbar. Ich versuche es erneut …', ready: false });
  }
  function connect() {
    last = Date.now();
    const current = new Peer(randomKey(), options);
    peer = current;
    current.on('error', () => {
      if (peer === current && !link?.open) reconnect();
    });
    current.on('open', () => {
      if (current !== peer || link) return;
      const channel = current.connect(room(code), { reliable: true, serialization: 'json' });
      link = channel;
      channel.on('open', () => send(channel, { type: 'join', token, name }));
      channel.on('close', () => {
        if (link === channel) reconnect();
      });
      channel.on('error', () => {
        if (link === channel) reconnect();
      });
      channel.on('data', (message: unknown) => {
        if (link !== channel || !message || typeof message !== 'object' || !('type' in message))
          return;
        if (message.type === 'rejected' || message.type === 'replaced') {
          halted = true;
          stop();
          update({
            ready: false,
            rejected: true,
            status:
              message.type === 'rejected'
                ? 'Name vergeben. Wähle einen anderen Namen.'
                : 'Du spielst in einem anderen Tab.',
          });
          return;
        }
        if (
          message.type === 'state' &&
          'game' in message &&
          'id' in message &&
          typeof message.id === 'string'
        ) {
          const state = message.game as Game;
          if (!Array.isArray(state?.players) || !Array.isArray(state.queue)) return;
          const me = state.players.find((p) => p?.id === message.id);
          if (!me) return;
          game = state;
          id = me.id;
          save('name', me.name);
          save(`name:${code}`, me.name);
          save('last', code);
          attempts = 0;
          update({ game, id, status: '', ready: true });
        }
        last = Date.now();
      });
    });
  }
  function tick() {
    if (halted) return;
    if (!peer) {
      if (Date.now() >= retry) connect();
      return;
    }
    if (Date.now() - last > timeout) {
      reconnect();
      return;
    }
    if (link?.open && game) send(link, { type: 'ping' });
  }
  update({ status: 'Verbinde mit dem Host …', ready: false });
  connect();
  return {
    tick,
    stop,
    act: (action: Action) => {
      if (!link || !game) return;
      if (Date.now() - last > timeout) {
        reconnect();
        return;
      }
      if (action.type === 'buzz' || action.type === 'pass')
        send(link, { type: action.type, round: game.sequence });
      if (action.type === 'profile') send(link, action);
      if (action.type === 'offline') send(link, { type: 'leave' });
    },
  };
}

export function openTable({ code, name }: Session, update: Update) {
  if (!window.RTCPeerConnection) {
    update({
      ready: false,
      status: 'WebRTC fehlt. Öffne den Link in Safari, Chrome oder Firefox.',
    });
    return;
  }
  const owner = randomKey();
  const key = `tab:${code}${name ? ':guest' : ':host'}`;
  let instance: ReturnType<typeof host> | undefined;
  function stop() {
    instance?.stop();
    instance = undefined;
  }
  function check() {
    if (read(key) !== owner) {
      stop();
      update({ ready: false, status: 'Dieser Tisch ist in einem anderen Tab geöffnet.' });
    } else instance?.tick();
  }
  function start() {
    if (instance) return;
    if (read(key) !== owner) {
      check();
      return;
    }
    instance = name ? guest(code, name, update) : host(code, update, owner);
  }
  save(key, owner);
  start();
  const timer = setInterval(check, 2000);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', start);
  window.addEventListener('online', check);
  window.addEventListener('storage', check);
  document.addEventListener('visibilitychange', check);
  return {
    act: (action: Action) => {
      if (read(key) === owner) instance?.act(action);
    },
    dispose: () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', start);
      window.removeEventListener('online', check);
      window.removeEventListener('storage', check);
      document.removeEventListener('visibilitychange', check);
      stop();
    },
  };
}
