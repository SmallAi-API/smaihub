import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({ contexts: [] as FakeContext[], started: 0 }));

class FakeParam {
  value = 0;
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  setTargetAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  type = '';
  buffer: unknown;
  connect(next: unknown) {
    return next;
  }
  start() {
    made.started++;
  }
  stop() {}
  addEventListener() {}
}
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  state = 'running';
  resume = vi.fn(async () => {});
  suspend = vi.fn(async () => {});
  close = vi.fn(async () => {});
  constructor() {
    made.contexts.push(this);
  }
  createGain = () => new FakeNode();
  createOscillator = () => new FakeNode();
  createBiquadFilter = () => new FakeNode();
  createBufferSource = () => new FakeNode();
  createBuffer = (_: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
}

beforeEach(() => {
  made.contexts.length = 0;
  made.started = 0;
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const load = async () => (await import('./engine')).santaAudio;

describe('Santa sound engine', () => {
  it('stays silent and safe without Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const audio = await load();
    audio.unlock();
    expect(() => audio.play('send')).not.toThrow();
    expect(made.contexts).toHaveLength(0);
  });
  it('drops sounds before the first gesture instead of queueing them', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const audio = await load();
    audio.play('send');
    expect(made.started).toBe(0);
    audio.unlock();
    expect(made.contexts).toHaveLength(1);
    expect(made.started).toBe(0);
    audio.play('send');
    expect(made.started).toBeGreaterThan(0);
    audio.dispose();
  });
  it('remembers mute across visits and throttles repeats', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    let audio = await load();
    expect(audio.isMuted()).toBe(false);
    audio.unlock();
    audio.setMuted(true);
    audio.play('chime');
    expect(made.started).toBe(0);
    audio.dispose();
    vi.resetModules();
    audio = await load();
    expect(audio.isMuted()).toBe(true);
    audio.setMuted(false);
    audio.unlock();
    audio.play('tap');
    const once = made.started;
    audio.play('tap');
    expect(made.started).toBe(once);
    audio.dispose();
  });
  it('suspends while the page is hidden', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const audio = await load();
    audio.unlock();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(made.contexts[0].suspend).toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    audio.dispose();
  });
});
