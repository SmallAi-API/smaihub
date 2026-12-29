import { describe, expect, it, vi } from 'vitest';

import { getResponseTimeoutMessage } from './responseTimeoutMessage';

describe('getResponseTimeoutMessage', () => {
  it.each([
    [{ elapsedMs: 180_000, stage: 'first_chunk', timeoutMs: 180_000 }, 'FirstChunk', 3],
    // The answer ran for a while first: only the silence counts.
    [{ elapsedMs: 480_000, stage: 'stream_idle', timeoutMs: 180_000 }, 'StreamIdle', 3],
    [{ elapsedMs: 660_000, stage: 'too_slow', timeoutMs: 600_000 }, 'TooSlow', 11],
  ])('selects the message and duration for %o', (body, stage, minutes) => {
    const t = vi.fn((key: string) => key);
    expect(
      getResponseTimeoutMessage(
        t as unknown as Parameters<typeof getResponseTimeoutMessage>[0],
        body,
        'Nvidia',
      ),
    ).toBe(`ProviderResponseTimeout${stage}`);
    expect(t).toHaveBeenCalledWith(expect.any(String), {
      minutes,
      ns: 'modelRuntime',
      provider: 'Nvidia',
    });
  });
});
