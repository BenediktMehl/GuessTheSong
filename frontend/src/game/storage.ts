import { avatars, type Game, initial } from './model';

const memory = new Map<string, string>();
export let volatile = false;
export function read(key: string) {
  try {
    if (!volatile) return localStorage.getItem(`gms2:${key}`);
  } catch {
    volatile = true;
  }
  return memory.get(key) ?? null;
}
export function save(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(`gms2:${key}`, value);
  } catch {
    volatile = true;
  }
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomKey = (size = 26) =>
  Array.from(crypto.getRandomValues(new Uint8Array(size)), (n) => alphabet[n % 32]).join('');
export const validCode = (code: string) => /^[A-HJ-NP-Z2-9]{8}$/.test(code);

export type Table = { game: Game; seats: Record<string, string> };
export function restore(code: string): Table {
  try {
    const table = JSON.parse(read(`host:${code}`) || '') as Table;
    table.game.players = table.game.players.map((p, i) => ({
      ...p,
      avatar: p.avatar ?? avatars[i % avatars.length],
      online: false,
    }));
    return table;
  } catch {
    return { game: initial(), seats: {} };
  }
}
