import { describe, expect, it } from 'vitest';
import { type Action, change, cleanName, type Game, initial } from './model';
import { randomKey, restore, save, validCode } from './storage';

function run(...actions: Action[]) {
  const game: Game = {
    ...initial(),
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id, online: true, points: 0 })),
  };
  return actions.reduce(change, change(game, { type: 'start' }));
}
const buzz = (id: string): Action => ({ type: 'buzz', id });
const points = (game: Game) => game.players.map((p) => p.points);
describe('authoritative table', () => {
  it('refuses to start without anyone online', () => {
    expect(change(initial(), { type: 'start' })).toEqual(initial());
  });
  it('rejects repeat, unknown and conflicting actions', () => {
    const game = run(
      buzz('a'),
      buzz('b'),
      buzz('a'),
      buzz('x'),
      { type: 'pass', id: 'a' },
      { type: 'right', id: 'b' }
    );
    expect(game.queue).toEqual(['a', 'b']);
    expect(points(game)).toEqual([0, 0, 0]);
  });
  it('allows one partial and scores only the correct answer', () => {
    const game = run(
      buzz('a'),
      buzz('b'),
      { type: 'partial', id: 'a' },
      { type: 'partial', id: 'b' },
      buzz('a')
    );
    expect(game.queue).toEqual(['b']);
    const result = change(game, { type: 'right', id: 'b' });
    expect(points(result)).toEqual([0, 1, 0]);
    expect(change(result, { type: 'right', id: 'b' })).toBe(result);
  });
  it('awards the half point only once even on end and skip', () => {
    const game = run(
      buzz('a'),
      { type: 'partial', id: 'a' },
      { type: 'pass', id: 'b' },
      { type: 'pass', id: 'c' }
    );
    expect(game.phase).toBe('result');
    expect(points(change(change(game, { type: 'skip' }), { type: 'end' }))).toEqual([0.5, 0, 0]);
  });
  it('lets an offline player resume before expiry without losing position', () => {
    const game = run(
      buzz('a'),
      buzz('b'),
      { type: 'offline', id: 'a' },
      { type: 'online', id: 'a' },
      { type: 'expire', id: 'a' }
    );
    expect(game.queue).toEqual(['a', 'b']);
  });
  it('skips vanished players and lets them buzz again on return', () => {
    const game = run(
      buzz('a'),
      buzz('b'),
      { type: 'offline', id: 'a' },
      { type: 'expire', id: 'a' },
      buzz('a')
    );
    expect(game.queue).toEqual(['b']);
    expect(change(change(game, { type: 'online', id: 'a' }), buzz('a')).queue).toEqual(['b', 'a']);
  });
  it('clears answers and points on rematch but never reuses a round identifier', () => {
    const next = run(
      buzz('a'),
      { type: 'right', id: 'a' },
      { type: 'end' },
      { type: 'reset' },
      { type: 'start' }
    );
    expect(next.round).toBe(1);
    expect(next.sequence).toBe(2);
    expect(points(next)).toEqual([0, 0, 0]);
    expect(next.players.every((p) => !p.answer)).toBe(true);
  });
  it('restores points and queue without assuming a live connection', () => {
    const game = run(buzz('a'), { type: 'right', id: 'a' }, { type: 'start' }, buzz('b'));
    save('host:test', JSON.stringify({ game, seats: { secret: 'a' } }));
    const table = restore('test');
    expect(table.game.queue).toEqual(['b']);
    expect(points(table.game)).toEqual([1, 0, 0]);
    expect(table.game.players.every((p) => !p.online)).toBe(true);
    expect(table.seats.secret).toBe('a');
  });
  it('normalizes names and generates shareable codes', () => {
    expect(cleanName('  A\u0308  \u202e B ')).toBe('Ä B');
    for (let i = 0; i < 100; i++) expect(validCode(randomKey(8))).toBe(true);
  });
  it('maintains queue and scoring invariants across 20000 mixed events', () => {
    let seed = 3187;
    const random = (max: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % max;
    };
    let game = run();
    const actions = [
      'buzz',
      'buzz',
      'buzz',
      'offline',
      'online',
      'pass',
      'wrong',
      'right',
      'partial',
      'expire',
      'start',
      'skip',
    ] as const;
    for (let i = 0; i < 20000; i++) {
      const before = game;
      game = change(game, {
        type: actions[random(actions.length)],
        id: ['a', 'b', 'c', 'unknown'][random(4)],
      });
      const delta = points(game).reduce((sum, n, j) => sum + n - before.players[j].points, 0);
      if (
        delta < 0 ||
        delta > 1 ||
        (delta > 0 && game.phase !== 'result') ||
        new Set(game.queue).size !== game.queue.length ||
        game.queue.some((id) => !game.players.find((p) => p.id === id && !p.answer)) ||
        (game.phase !== 'play' && game.queue.length)
      )
        throw Error(`Invalid transition at event ${i}`);
    }
    expect(game.round).toBeGreaterThan(100);
  });
});

it('ends only on awarded points, including overshooting a target', () => {
  const game = run({ type: 'target', points: 0.5 }, buzz('a'), buzz('b'), {
    type: 'partial',
    id: 'a',
  });
  expect(game.phase).toBe('play');
  const end = change(game, { type: 'right', id: 'b' });
  expect(end.phase).toBe('end');
  expect(points(end)).toEqual([0, 1, 0]);
  expect(change(end, { type: 'reset' }).target).toBe(0.5);
  for (const points of [-1, 0, 0.2, Infinity, NaN])
    expect(change(game, { type: 'target', points })).toBe(game);
});
it('keeps the song secret during play and ignores late solutions', () => {
  const playing = run();
  const reveal: Action = { type: 'reveal', sequence: 1, song: 'Title · A, B' };
  expect(change(playing, reveal)).toBe(playing);
  const result = change(change(playing, { type: 'skip' }), reveal);
  expect(result.song).toBe('Title · A, B');
  const next = change(change(result, { type: 'start' }), { type: 'skip' });
  expect(change(next, reveal).song).toBeUndefined();
});
it('preserves scores and queue while editing a profile', () => {
  const game = run(buzz('a'), { type: 'right', id: 'a' }, { type: 'start' }, buzz('a'));
  const edit: Action = { type: 'profile', id: 'a', name: '  Anna ', avatar: '🐮' };
  const updated = change(game, edit);
  expect(updated.players[0]).toMatchObject({ name: 'Anna', avatar: '🐮', points: 1 });
  expect(updated.queue).toEqual(['a']);
  expect(change(game, { ...edit, name: ' B ' })).toBe(game);
  expect(change(game, { ...edit, avatar: 'xyz' })).toBe(game);
});
