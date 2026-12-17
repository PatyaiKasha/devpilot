import { describe, expect, it } from 'vitest';
import { runSeeds, seedOwnerId, seeds } from '../src/index.js';

const OWNER_ID = '00000000-0000-4000-8000-0000000000aa';
const silent = { log: () => {}, ownerId: OWNER_ID };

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

describe('runSeeds owner', () => {
  it('passes the owner to every seed', async () => {
    const seen = [];
    const list = [{ name: 'a', run: async (_db, context) => seen.push(context) }];
    await runSeeds({}, list, silent);
    expect(seen).toEqual([{ ownerId: OWNER_ID }]);
  });

  it.each([undefined, '', 'not-a-uuid'])('refuses to run seeds with ownerId %j', async (ownerId) => {
    const ran = [];
    const list = [{ name: 'a', run: async () => ran.push('a') }];
    await expect(runSeeds({}, list, { ...silent, ownerId })).rejects.toThrow(/ownerId must be a UUID/);
    expect(ran).toEqual([]);
  });

  it('needs no owner when there is nothing to seed', async () => {
    await expect(runSeeds({}, [], { log: () => {} })).resolves.toEqual([]);
  });
});

describe('seedOwnerId', () => {
  const SEED = '11111111-1111-4111-8111-111111111111';
  const DEV = '00000000-0000-4000-8000-000000000001';

  it('prefers SEED_OWNER_ID, else the development actor outside production', () => {
    for (const NODE_ENV of [undefined, 'development', 'test']) {
      expect(seedOwnerId({ NODE_ENV, SEED_OWNER_ID: SEED, DEV_AUTH_ACTOR_ID: DEV })).toBe(SEED);
      expect(seedOwnerId({ NODE_ENV, SEED_OWNER_ID: '', DEV_AUTH_ACTOR_ID: DEV })).toBe(DEV);
    }
  });

  it('never falls back to the development actor in production', () => {
    expect(seedOwnerId({ NODE_ENV: 'production', SEED_OWNER_ID: SEED, DEV_AUTH_ACTOR_ID: DEV })).toBe(SEED);
    expect(seedOwnerId({ NODE_ENV: 'production', DEV_AUTH_ACTOR_ID: DEV })).toBeUndefined();
  });

  it('is undefined when nothing is set, so runSeeds refuses to run', async () => {
    expect(seedOwnerId({})).toBeUndefined();
    await expect(runSeeds({}, seeds, { log: () => {}, ownerId: seedOwnerId({}) })).rejects.toThrow(/ownerId/);
  });
});
