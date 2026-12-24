// Web Audio handles short interaction cues. The page music shares this mute preference.

type SantaSound =
  | 'chime'
  | 'copy'
  | 'defeat'
  | 'drop'
  | 'error'
  | 'giggle'
  | 'hmm'
  | 'hoho'
  | 'oops'
  | 'pop'
  | 'release'
  | 'ribbon'
  | 'send'
  | 'tap';

const KEY = 'santa-2026:sound';
const cooldown: Partial<Record<SantaSound, number>> = {
  copy: 300,
  error: 2000,
  hoho: 1500,
  ribbon: 80,
  tap: 80,
};
const maxVoices = 3;

type Ctx = AudioContext;
let context: Ctx | undefined;
let master: GainNode | undefined;
let unlocked = false;
let voices = 0;
const last = new Map<SantaSound, number>();
const listeners = new Set<() => void>();

function readMuted() {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'off';
  } catch {
    return false;
  }
}
let muted = readMuted();

const AudioContextClass = () =>
  typeof window === 'undefined'
    ? undefined
    : (window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);

function onVisibility() {
  if (!context) return;
  if (document.hidden) void context.suspend().catch(() => {});
  else if (!muted) void context.resume().catch(() => {});
}

function tone(
  ctx: Ctx,
  out: AudioNode,
  at: number,
  {
    freq,
    to,
    dur,
    type = 'sine',
    gain = 0.3,
  }: { dur: number; freq: number; gain?: number; to?: number; type?: OscillatorType },
) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(env).connect(out);
  osc.start(at);
  osc.stop(at + dur + 0.02);
  return osc;
}

function noise(
  ctx: Ctx,
  out: AudioNode,
  at: number,
  {
    dur,
    freq = 1800,
    gain = 0.2,
    q = 0.8,
  }: { dur: number; freq?: number; gain?: number; q?: number },
) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  env.gain.value = gain;
  source.connect(filter).connect(env).connect(out);
  source.start(at);
  return source;
}

// Bell partials: a warm, original "North Pole" timbre.
const bell = (ctx: Ctx, out: AudioNode, at: number, freq: number, gain = 0.18, dur = 1.1) => {
  tone(ctx, out, at, { freq, dur, gain });
  tone(ctx, out, at, { freq: freq * 2.76, dur: dur * 0.5, gain: gain * 0.35 });
  return tone(ctx, out, at, { freq: freq * 5.4, dur: dur * 0.25, gain: gain * 0.15 });
};

const recipes: Record<
  SantaSound,
  (ctx: Ctx, out: AudioNode, t: number) => AudioScheduledSourceNode
> = {
  // Felt stamp: low thump plus a paper tick.
  send: (c, o, t) => {
    noise(c, o, t, { dur: 0.05, freq: 2600, gain: 0.12 });
    return tone(c, o, t, { freq: 150, to: 60, dur: 0.22, gain: 0.5 });
  },
  tap: (c, o, t) => noise(c, o, t, { dur: 0.06, freq: 3200, gain: 0.1, q: 1.4 }),
  giggle: (c, o, t) => {
    tone(c, o, t, { freq: 620, to: 520, dur: 0.09, type: 'triangle', gain: 0.14 });
    tone(c, o, t + 0.11, { freq: 700, to: 580, dur: 0.09, type: 'triangle', gain: 0.14 });
    return tone(c, o, t + 0.22, { freq: 780, to: 600, dur: 0.12, type: 'triangle', gain: 0.12 });
  },
  hmm: (c, o, t) => tone(c, o, t, { freq: 220, to: 290, dur: 0.42, type: 'triangle', gain: 0.18 }),
  oops: (c, o, t) => {
    tone(c, o, t, { freq: 520, dur: 0.12, type: 'triangle', gain: 0.16 });
    return tone(c, o, t + 0.13, { freq: 390, dur: 0.22, type: 'triangle', gain: 0.16 });
  },
  release: (c, o, t) =>
    tone(c, o, t, { freq: 880, to: 660, dur: 0.18, type: 'triangle', gain: 0.1 }),
  hoho: (c, o, t) => {
    tone(c, o, t, { freq: 196, to: 170, dur: 0.24, type: 'sawtooth', gain: 0.08 });
    tone(c, o, t + 0.3, { freq: 196, to: 170, dur: 0.24, type: 'sawtooth', gain: 0.08 });
    return tone(c, o, t + 0.6, { freq: 175, to: 140, dur: 0.42, type: 'sawtooth', gain: 0.08 });
  },
  // A long sigh, then a small bell: Santa gives up.
  defeat: (c, o, t) => {
    noise(c, o, t, { dur: 0.7, freq: 700, gain: 0.08, q: 0.4 });
    tone(c, o, t, { freq: 330, to: 196, dur: 0.7, type: 'triangle', gain: 0.12 });
    return bell(c, o, t + 0.72, 1047, 0.14, 0.9);
  },
  drop: (c, o, t) => {
    noise(c, o, t, { dur: 0.16, freq: 400, gain: 0.25 });
    return tone(c, o, t, { freq: 110, to: 55, dur: 0.2, gain: 0.35 });
  },
  ribbon: (c, o, t) =>
    noise(c, o, t, { dur: 0.07, freq: 2200 + Math.random() * 1200, gain: 0.06, q: 2 }),
  pop: (c, o, t) => {
    noise(c, o, t + 0.02, { dur: 0.12, freq: 3800, gain: 0.08 });
    return tone(c, o, t, { freq: 900, to: 180, dur: 0.14, gain: 0.35 });
  },
  // The campaign signature: an original celesta arpeggio G5–C6–E6–G6.
  chime: (c, o, t) => {
    bell(c, o, t, 784);
    bell(c, o, t + 0.12, 1047);
    bell(c, o, t + 0.24, 1319);
    return bell(c, o, t + 0.36, 1568, 0.2, 1.3);
  },
  copy: (c, o, t) => tone(c, o, t, { freq: 2400, to: 1800, dur: 0.05, type: 'square', gain: 0.04 }),
  error: (c, o, t) => {
    tone(c, o, t, { freq: 523, dur: 0.16, type: 'triangle', gain: 0.12 });
    return tone(c, o, t + 0.17, { freq: 392, dur: 0.24, type: 'triangle', gain: 0.12 });
  },
};

function notify() {
  for (const listener of listeners) listener();
}

export const santaAudio = {
  // Call from inside a pointer or key handler: browsers only resume audio there.
  unlock() {
    if (unlocked) return;
    const Ctor = AudioContextClass();
    if (!Ctor) return;
    try {
      context = new Ctor();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(context.destination);
      void context.resume().catch(() => {});
      document.addEventListener('visibilitychange', onVisibility);
      unlocked = true;
    } catch {
      context = undefined;
    }
  },
  play(name: SantaSound) {
    // Sounds triggered before the first gesture are dropped, never queued.
    if (!unlocked || muted || !context || !master) return;
    const now = performance.now();
    if (now - (last.get(name) ?? -Infinity) < (cooldown[name] ?? 120)) return;
    if (voices >= maxVoices) return;
    last.set(name, now);
    try {
      const node = recipes[name](context, master, context.currentTime + 0.01);
      voices++;
      node.addEventListener('ended', () => {
        voices = Math.max(0, voices - 1);
      });
    } catch {
      // Audio is decoration; a failure must never break the visit.
    }
  },
  isMuted: () => muted,
  setMuted(next: boolean) {
    muted = next;
    try {
      globalThis.localStorage?.setItem(KEY, next ? 'off' : 'on');
    } catch {
      // Private mode: keep the choice for this visit only.
    }
    if (context && master) {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(next ? 0 : 0.7, context.currentTime, 0.04);
      if (!next) void context.resume().catch(() => {});
    }
    notify();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  dispose() {
    document.removeEventListener('visibilitychange', onVisibility);
    void context?.close().catch(() => {});
    context = undefined;
    master = undefined;
    unlocked = false;
    voices = 0;
    last.clear();
  },
};
