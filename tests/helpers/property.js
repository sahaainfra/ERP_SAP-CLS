// PACK-47: property-based testing without a dependency. A seeded generator (mulberry32) makes every run repeatable; a failure names the
// seed and the case so it can be replayed: ERP_PROP_SEED=<seed> node --test tests/<file>.test.js. ERP_PROP_RUNS raises the number of cases.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return {
    next, int,
    pick: (xs) => xs[int(0, xs.length - 1)],
    bool: () => next() < 0.5,
    /** a decimal string with up to `scale` places, sometimes negative, biased to edges (zero, .5 boundaries, large values) */
    decimal: (maxWhole = 10_000_000, scale = 4, { negative = true } = {}) => {
      const edge = next();
      let whole = edge < 0.1 ? 0 : edge < 0.2 ? maxWhole : int(0, maxWhole);
      let frac = '';
      for (let i = 0; i < scale; i++) frac += String(int(0, 9));
      if (edge > 0.9 && scale > 0) frac = `${frac.slice(0, -1)}5`; // a half at the last place
      if (whole > maxWhole) whole = maxWhole;
      return `${negative && next() < 0.3 ? '-' : ''}${whole}${scale ? `.${frac}` : ''}`;
    },
  };
}

export const SEED = Number(process.env.ERP_PROP_SEED ?? 20261201);
export const RUNS = Number(process.env.ERP_PROP_RUNS ?? 500);

/** Run `check(gen, i)` RUNS times; a thrown assertion is re-thrown with the seed and case number. */
export function forAll(name, check, { runs = RUNS, seed = SEED } = {}) {
  const gen = rng(seed);
  for (let i = 0; i < runs; i++) {
    try { check(gen, i); } catch (e) { e.message = `${name}: case ${i} (ERP_PROP_SEED=${seed}) ${e.message}`; throw e; }
  }
}
