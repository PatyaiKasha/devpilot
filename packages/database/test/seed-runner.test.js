import { describe, expect, it } from 'vitest';
import { runSeeds, seeds } from '../src/index.js';

const silent = { log: () => {} };

describe('runSeeds', () => {
  it('runs seeds in order with the given client and returns their names', async () => {
    const db = { calls: [] };
    const list = [
      { name: 'first', run: async (client) => client.calls.push('first') },
      { name: 'second', run: async (client) => client.calls.push('second') },
    ];
    await expect(runSeeds(db, list, silent)).resolves.toEqual(['first', 'second']);
    expect(db.calls).toEqual(['first', 'second']);
  });

  it('validates the whole list before running anything', async () => {
    const db = { calls: [] };
    const ok = { name: 'ok', run: async (client) => client.calls.push('ok') };
    await expect(runSeeds(db, [ok, { name: 'ok', run: ok.run }], silent)).rejects.toThrow(/Duplicate seed name: ok/);
    await expect(runSeeds(db, [ok, { name: '', run: ok.run }], silent)).rejects.toThrow(TypeError);
    await expect(runSeeds(db, [ok, { name: 'no-run' }], silent)).rejects.toThrow(TypeError);
    expect(db.calls).toEqual([]);
  });

  it('stops at the first failing seed', async () => {
    const ran = [];
    const list = [
      { name: 'a', run: async () => ran.push('a') },
      { name: 'b', run: async () => { throw new Error('boom'); } },
      { name: 'c', run: async () => ran.push('c') },
    ];
    await expect(runSeeds({}, list, silent)).rejects.toThrow('boom');
    expect(ran).toEqual(['a']);
  });
});

describe('seed registry', () => {
  it('is a valid seed list', async () => {
    await expect(runSeeds({}, seeds.map((s) => ({ ...s, run: async () => {} })), silent)).resolves.toHaveLength(seeds.length);
  });
});
