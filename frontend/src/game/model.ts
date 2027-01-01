export const avatars = ['🐮', '🐸', '🦊', '🐙', '🐼', '🦄', '🐵', '🐧', '🐨', '🦖', '🐥', '🦝'];

export type Player = {
  id: string;
  name: string;
  avatar?: string;
  points: number;
  online: boolean;
  answer?: 'wrong' | 'partial' | 'pass' | 'right';
};

export type Game = {
  phase: 'lobby' | 'play' | 'result' | 'end';
  target?: number;
  song?: string;
  round: number;
  sequence: number;
  players: Player[];
  queue: string[];
};

export type Action =
  | { type: 'target'; points?: number }
  | { type: 'profile'; id: string; name: string; avatar: string }
  | { type: 'reveal'; sequence: number; song: string }
  | { type: 'start' | 'skip' | 'end' | 'reset' }
  | { type: 'buzz' | 'pass' | 'expire' | 'offline' | 'online'; id: string }
  | { type: 'right' | 'partial' | 'wrong'; id: string };

export const initial = (): Game => ({
  phase: 'lobby',
  round: 0,
  sequence: 0,
  players: [],
  queue: [],
});

export function cleanName(input: string) {
  return Array.from(
    input
      .normalize('NFC')
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .trim()
      .replace(/\s+/g, ' ')
  )
    .slice(0, 20)
    .join('');
}

function finish(game: Game): Game {
  const full = game.players.some((p) => p.answer === 'right');
  const players = game.players.map((p) => ({
    ...p,
    points: p.points + (p.answer === 'right' ? 1 : !full && p.answer === 'partial' ? 0.5 : 0),
  }));
  const target = game.target;
  return {
    ...game,
    players,
    queue: [],
    phase: target && players.some((p) => p.points >= target) ? 'end' : 'result',
  };
}

export function change(game: Game, action: Action): Game {
  const { players, queue, phase } = game;
  const online = players.filter((p) => p.online);
  switch (action.type) {
    case 'target': {
      const target = action.points;
      if (
        phase === 'end' ||
        (target !== undefined && (!Number.isSafeInteger(target * 2) || target <= 0))
      )
        return game;
      const updated = { ...game, target };
      return target && players.some((p) => p.points >= target)
        ? change(updated, { type: 'end' })
        : updated;
    }
    case 'reveal':
      return (phase === 'result' || phase === 'end') &&
        game.sequence === action.sequence &&
        !game.song &&
        action.song.trim()
        ? { ...game, song: action.song.trim() }
        : game;
    case 'profile': {
      const name = cleanName(action.name);
      const { id, avatar } = action;
      if (
        !name ||
        !avatars.includes(avatar) ||
        !players.some((p) => p.id === id) ||
        players.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())
      )
        return game;
      return { ...game, players: players.map((p) => (p.id === id ? { ...p, name, avatar } : p)) };
    }
    case 'reset':
      return phase === 'end'
        ? {
            ...initial(),
            target: game.target,
            sequence: game.sequence,
            players: players.map((p) => ({ ...p, answer: undefined, points: 0 })),
          }
        : game;
    case 'start':
      if ((phase !== 'lobby' && phase !== 'result') || !online.length) return game;
      return {
        ...game,
        phase: 'play',
        song: undefined,
        round: game.round + 1,
        sequence: game.sequence + 1,
        players: players.map((p) => ({ ...p, answer: undefined })),
      };
    case 'end':
      return { ...(phase === 'play' ? finish(game) : game), phase: 'end' };
    case 'skip':
      return phase === 'play' ? finish(game) : game;
  }
  const { id, type } = action;
  const player = players.find((p) => p.id === id);
  if (!player) return game;
  if (type === 'offline' || type === 'online') {
    const connected = type === 'online';
    return player.online === connected
      ? game
      : { ...game, players: players.map((p) => (p === player ? { ...p, online: connected } : p)) };
  }
  if (phase !== 'play' || player.answer) return game;
  if (type === 'expire') {
    return player.online || !queue.includes(id)
      ? game
      : { ...game, queue: queue.filter((key) => key !== id) };
  }
  if (type === 'buzz' || type === 'pass') {
    if (!player.online || queue.includes(id)) return game;
    if (type === 'buzz') return { ...game, queue: [...queue, id] };
  } else if (queue[0] !== id || (type === 'partial' && players.some((p) => p.answer === 'partial')))
    return game;
  const next: Game = {
    ...game,
    queue: queue.filter((key) => key !== id),
    players: players.map((p) => (p === player ? { ...p, answer: type } : p)),
  };
  return type === 'right' ||
    (!next.queue.length && next.players.every((p) => p.answer || !p.online))
    ? finish(next)
    : next;
}
