import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const windows = 'version: 1.2.3\nfiles:\n  - url: app.exe\nreleaseDate: "2026-01-09"';

afterEach(() => vi.unstubAllGlobals());

describe('stable download manifest', () => {
  it('keeps the legacy URL and both Mac architectures on the stable channel', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(windows))
      .mockResolvedValueOnce(new Response('files:\n  - url: app-arm64.dmg\n  - url: app-x64.dmg'));
    vi.stubGlobal('fetch', fetch);
    const response = await GET();
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/stable/stable.yml',
      '/stable/stable-mac.yml',
    ]);
    expect(fetch.mock.calls.every(([, init]) => init.next.revalidate === 300)).toBe(true);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    const info = await response.json();
    expect(info).toMatchObject({
      downloadUrl: expect.stringMatching(/\/stable\/app\.exe$/),
      downloads: [
        { platform: 'windows', url: info.downloadUrl },
        { arch: 'arm64', platform: 'mac', url: expect.stringMatching(/\/stable\/app-arm64\.dmg$/) },
        { arch: 'x64', platform: 'mac', url: expect.stringMatching(/\/stable\/app-x64\.dmg$/) },
      ],
      releaseDate: '2026-01-09',
      version: '1.2.3',
    });
  });

  it('keeps Windows available when the Mac manifest is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(windows))
        .mockResolvedValueOnce(new Response('<Error />')),
    );
    expect((await (await GET()).json()).downloads).toHaveLength(1);
  });

  it('does not cache an invalid Windows manifest', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<Error />')));
    const response = await GET();
    expect(response.status).toBe(502);
    expect(response.headers.has('cache-control')).toBe(false);
  });
});
