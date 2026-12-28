import { describe, it, expect } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { seedDemoCatalog } from './demo';

describe('seedDemoCatalog', () => {
  it('stamps demo products with the given currency instead of the schema default usd', async () => {
    let updatedCurrency: string | undefined;

    const db = {
      prepare: (sql: string) => ({
        // batch() calls: capture the currency bound to the UPDATE statement
        bind: (...args: unknown[]) => ({
          run: async () => {
            if (sql.startsWith('UPDATE products SET currency')) {
              updatedCurrency = args[0] as string;
            }
          },
        }),
        // catalogIsEmpty SELECT path (not called here, but guard anyway)
        first: async () => ({ n: 0 }),
        all: async () => ({ results: [] }),
        run: async () => {},
      }),
      batch: async (stmts: ReturnType<D1Database['prepare']>[]) => {
        for (const s of stmts) await (s as unknown as { run(): Promise<void> }).run();
        return [];
      },
    } as unknown as D1Database;

    await seedDemoCatalog(db, 'eur');

    expect(updatedCurrency).toBe('eur');
  });
});
