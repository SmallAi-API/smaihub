import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

const { db, dispatch, run, serve } = vi.hoisted(() => {
  const run = vi.fn((_step, fn) => fn());
  return {
    db: {},
    dispatch: vi.fn(),
    run,
    serve: vi.fn((handler, _options) => async () => Response.json(await handler({ run }))),
  };
});

vi.mock('@upstash/workflow/hono', () => ({ serve }));
vi.mock('@/database/server', () => ({ getServerDB: () => db }));
vi.mock('@/envs/app', () => ({ appEnv: { APP_URL: 'https://app.example.org' } }));
vi.mock('@/libs/qstash', () => ({ qstashClient: {} }));
vi.mock('@/server/services/cronDispatcher', () => ({ executeDispatch: dispatch }));

describe('cron dispatcher workflow', () => {
  it('preserves the scheduled callback, concurrency limit and dispatch step', async () => {
    const { cronDispatcher } = await import('./cronDispatcher');
    const result = { dispatched: 2, errors: 0, scanned: 3 };
    dispatch.mockResolvedValue(result);
    const app = new Hono().post('/api/workflows/cron-dispatcher', cronDispatcher);
    const response = await app.request('/api/workflows/cron-dispatcher', { method: 'POST' });
    expect(await response.json()).toEqual(result);
    expect(serve).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        flowControl: { key: 'cron-dispatcher', parallelism: 1, ratePerSecond: 1 },
        url: 'https://app.example.org/api/workflows/cron-dispatcher',
      }),
    );
    expect(run).toHaveBeenCalledWith('cron:dispatch', expect.any(Function));
    expect(dispatch).toHaveBeenCalledWith(db);
  });
});
