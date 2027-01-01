import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type Command, Controller, key } from './spotify';

const api = vi.fn<typeof fetch>();
const status = (n: number) => new Response(null, { status: n });
function track(uri = 'first', playing = false, position = 21000, device = 'speaker') {
  return Response.json({
    device: { id: device, is_active: true, name: 'Box' },
    context: { uri: 'spotify:playlist:table' },
    is_playing: playing,
    progress_ms: position,
    item: { uri, name: uri, duration_ms: 220000, artists: [{ name: 'Test' }] },
  });
}
const sync = (round: number, playing = false): Command => ({
  type: 'sync',
  target: { round, sequence: round, finished: false, playing },
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', api);
  api.mockReset();
  sessionStorage.clear();
  sessionStorage.setItem(
    key,
    JSON.stringify({ access: 'test', until: Date.now() + 100000, refresh: 'refresh' })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('refreshes once after 401 and preserves a nonrotated refresh token', async () => {
  api
    .mockResolvedValueOnce(status(401))
    .mockResolvedValueOnce(Response.json({ access_token: 'updated', expires_in: 3600 }))
    .mockResolvedValueOnce(track());
  const state = await new Controller().run({ type: 'read' });
  expect(state?.uri).toBe('first');
  expect(JSON.parse(sessionStorage.getItem(key) || '')).toMatchObject({
    access: 'updated',
    refresh: 'refresh',
  });
  expect(api.mock.calls[2][1]?.headers).toMatchObject({ Authorization: 'Bearer updated' });
});
it('rechecks a temporarily missing Connect device', async () => {
  api.mockResolvedValueOnce(status(204)).mockResolvedValueOnce(track());
  const state = new Controller().run({ type: 'read' });
  await vi.runAllTimersAsync();
  expect((await state)?.uri).toBe('first');
});
it('does not send a seek intended for a different track', async () => {
  api.mockResolvedValueOnce(track('second'));
  await expect(new Controller().run({ type: 'seek', ms: 20000, uri: 'first' })).rejects.toThrow(
    'gewechselt'
  );
  expect(api).toHaveBeenCalledTimes(1);
});
it('rejects stale confirmation from a different speaker', async () => {
  api
    .mockResolvedValueOnce(track())
    .mockResolvedValueOnce(status(204))
    .mockResolvedValueOnce(track('first', true, 21000, 'other'));
  const check = expect(new Controller().run({ type: 'play' })).rejects.toThrow('Wiedergabegerät');
  await vi.runAllTimersAsync();
  await check;
});
it('never repeats an ambiguous skip across reloads', async () => {
  const controller = new Controller();
  api
    .mockResolvedValueOnce(track())
    .mockResolvedValueOnce(track())
    .mockRejectedValueOnce(Error('timeout'))
    .mockResolvedValueOnce(track());
  await controller.run(sync(1));
  await expect(controller.run(sync(2, true))).rejects.toThrow('timeout');
  await expect(new Controller().run(sync(2, true))).rejects.toThrow('unbestätigt');
  expect(api.mock.calls.filter(([url]) => String(url).includes('/next?'))).toHaveLength(1);
});
it('replays the recorded song even when Spotify moved on', async () => {
  const controller = new Controller();
  api
    .mockResolvedValueOnce(track())
    .mockResolvedValueOnce(track('second'))
    .mockResolvedValueOnce(status(204))
    .mockResolvedValueOnce(track('first', true, 0));
  await controller.run(sync(1));
  const result = controller.run({ type: 'replay' });
  await vi.runAllTimersAsync();
  expect((await result)?.uri).toBe('first');
  expect(JSON.parse(String(api.mock.calls[2][1]?.body))).toEqual({
    context_uri: 'spotify:playlist:table',
    offset: { uri: 'first' },
    position_ms: 0,
  });
});
it('serializes competing play and pause commands', async () => {
  const controller = new Controller();
  api
    .mockResolvedValueOnce(track())
    .mockResolvedValueOnce(status(204))
    .mockResolvedValueOnce(track('first', true))
    .mockResolvedValueOnce(track('first', true))
    .mockResolvedValueOnce(status(204))
    .mockResolvedValueOnce(track());
  const result = Promise.all([controller.run({ type: 'play' }), controller.run({ type: 'pause' })]);
  await vi.runAllTimersAsync();
  expect((await result).map((s) => s?.playing)).toEqual([true, false]);
});
it('honors Retry-After even when the player is refreshed', async () => {
  api
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '4' } }))
    .mockResolvedValueOnce(track());
  const controller = new Controller();
  await expect(controller.run({ type: 'read' })).rejects.toThrow('4 Sekunden');
  await expect(controller.run({ type: 'read' })).rejects.toThrow('Pause');
  expect(api).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(4100);
  expect((await controller.run({ type: 'read' }))?.uri).toBe('first');
});

it('skips the preview only once when the first round is restored', async () => {
  const controller = new Controller();
  controller.prepareStart(1);
  api
    .mockResolvedValueOnce(track('preview', true))
    .mockResolvedValueOnce(status(204))
    .mockResolvedValueOnce(track('game', true))
    .mockResolvedValueOnce(track('game', true));
  const result = controller.run(sync(1, true));
  await vi.runAllTimersAsync();
  expect((await result)?.uri).toBe('game');
  await new Controller().run(sync(1, true));
  expect(api.mock.calls.filter(([url]) => String(url).includes('/next?'))).toHaveLength(1);
});

it('does not retry a timed-out skip from the lobby after reload', async () => {
  const controller = new Controller();
  controller.prepareStart(1);
  api
    .mockResolvedValueOnce(track('preview'))
    .mockRejectedValueOnce(Error('timeout'))
    .mockResolvedValueOnce(track('preview'));
  await expect(controller.run(sync(1, true))).rejects.toThrow('timeout');
  await expect(new Controller().run(sync(1, true))).rejects.toThrow('unbestätigt');
  expect(api.mock.calls).toHaveLength(3);
});
