/** Seeded RNG：一个 run seed 派生独立流，避免战斗与掉落互相消耗。 */

export function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function nextSeed() {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export function mulberry32(a: number): () => number {
  return function rng() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(parts: Array<string | number>): number {
  return xmur3(parts.map(String).join('|'))();
}

export function createRng(runSeed: string, stream: string, ...parts: Array<string | number>): () => number {
  return mulberry32(hashSeed([runSeed, stream, ...parts]));
}

export function randomInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pickIndex(rng: () => number, length: number): number {
  if (length <= 0) throw new Error('无法从空列表中选取');
  return Math.floor(rng() * length);
}

export function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[pickIndex(rng, list.length)];
}

export function createRunSeed(): string {
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(7, '0');
  return `${time}-${rand}`;
}
