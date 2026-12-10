import { readFileSync } from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const html = readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');

const loadHandler = async () => {
  const { customBrandingLoadingScreen } = await import('./customBrandingLoadingScreen');
  const plugin = customBrandingLoadingScreen();
  return (plugin.transformIndexHtml as { handler: (html: string) => string }).handler;
};

describe('customBrandingLoadingScreen', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('keeps the spinner inside the boot shell for smai.ai', async () => {
    vi.doMock('@lobechat/business-const/branding', () => ({ BRANDING_NAME: 'smai.ai' }));
    const handler = await loadHandler();

    const result = handler(html);
    expect(result).toBe(html);
    const document = new DOMParser().parseFromString(result, 'text/html');
    expect(
      document.querySelector('#loading-card > [role="status"] > .loading-spinner'),
    ).not.toBeNull();
    expect(document.querySelector('#loading-brand svg')).toBeNull();
  });

  it('replaces the spinner with the custom brand inside the boot shell', async () => {
    vi.doMock('@lobechat/business-const/branding', () => ({ BRANDING_NAME: 'AI Workstation' }));
    const handler = await loadHandler();

    const document = new DOMParser().parseFromString(handler(html), 'text/html');
    const brand = document.querySelector('#loading-screen > #loading-card > #loading-brand');
    expect(brand?.textContent).toBe('AI Workstation');
    expect(brand?.querySelector('.loading-spinner')).toBeNull();
    expect(document.querySelector('#loading-screen > #loading-nav')).not.toBeNull();
    expect(document.querySelector('body > #root')).not.toBeNull();
  });

  it('escapes HTML-sensitive characters in the brand name', async () => {
    vi.doMock('@lobechat/business-const/branding', () => ({ BRANDING_NAME: 'A<B>&"C' }));
    const handler = await loadHandler();

    const result = handler(html);
    expect(result).toContain('A&lt;B&gt;&amp;&quot;C');
    expect(result).not.toContain('A<B>');
  });
});
