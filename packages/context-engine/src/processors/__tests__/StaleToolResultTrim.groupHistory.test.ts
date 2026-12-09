import { describe, expect, it } from 'vitest';

import { GroupMessageFlattenProcessor } from '../GroupMessageFlatten';
import { createContext, createProcessor, recencyPadding } from '../testUtils';

describe('GroupMessageFlattenProcessor and StaleToolResultTrimProcessor', () => {
  const T0 = Date.parse('2026-09-20T08:00:00Z');
  const MIN = 60_000;

  // The server hands the engine assistant groups, and the gap is read from
  // the flattened row before the trigger. While every flattened row carried
  // its group's start time, a follow-up seconds after a run longer than the
  // TTL measured the whole run as idle time, read the warm cache as cold, and
  // rewrote it.
  it('counts a quick follow-up after a long run as warm', async () => {
    const at = (offsetMs: number) => T0 + offsetMs;
    const readCall = {
      apiName: 'readFile',
      arguments: JSON.stringify({ loc: [0, 200], path: '/a.ts' }),
      id: 'call_read',
      identifier: 'lobe-local-system',
      type: 'builtin',
    };
    const writeCall = {
      ...readCall,
      apiName: 'writeFile',
      arguments: JSON.stringify({ path: '/a.ts' }),
      id: 'call_write',
    };
    const step = (id: string, createdAt: number) => ({ content: id, createdAt, id });

    const { messages } = await new GroupMessageFlattenProcessor().process(
      createContext([
        { content: 'refactor a.ts', createdAt: at(0), id: 'u0', role: 'user' },
        {
          children: [
            {
              ...step('read', at(1000)),
              tools: [
                {
                  ...readCall,
                  result: {
                    content: 'x'.repeat(5000),
                    createdAt: at(MIN),
                    id: 't-read',
                    state: { loc: [0, 200], path: '/a.ts' },
                  },
                },
              ],
            },
            {
              ...step('write', at(2 * MIN)),
              tools: [
                {
                  ...writeCall,
                  result: {
                    content: 'Successfully wrote to /a.ts',
                    createdAt: at(2 * MIN + 5000),
                    id: 't-write',
                    state: { path: '/a.ts', success: true },
                  },
                },
              ],
            },
            step('verify 1', at(4 * MIN)),
            step('verify 2', at(6 * MIN)),
            step('verify 3', at(8 * MIN)),
            step('done', at(10 * MIN)),
          ],
          content: '',
          createdAt: at(1000),
          id: 'read',
          role: 'assistantGroup',
          updatedAt: at(10 * MIN),
        },
        {
          content: 'also update the docs',
          createdAt: at(10 * MIN + 30_000),
          id: 'u1',
          role: 'user',
        },
        ...recencyPadding(3),
      ]),
    );

    const result = await createProcessor().process(createContext(messages));

    expect(result.metadata.staleToolResultTrim).toMatchObject({
      cacheWarm: true,
      gapMs: 30_000,
    });
  });
});
