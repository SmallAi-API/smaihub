import { describe, expect, it } from 'vitest';

import { paginateChat } from './chatImage';
import { wrapLetter } from './saveCard';

describe('wrapping a Christmas letter for chat images', () => {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const width = (value: string) => [...segmenter.segment(value)].length;

  it('preserves blank lines and keeps emoji sequences intact', () => {
    expect(wrapLetter('好呀🎅🏻🎄\r\n\r\n小熊🐻‍❄️', (line) => width(line) <= 3)).toEqual([
      '好呀🎅🏻',
      '🎄',
      '',
      '小熊🐻‍❄️',
    ]);
  });

  it('keeps punctuation with Chinese text and never strands an opening quote', () => {
    const message = '今年的小事，关于「第一次」下雪。';
    const lines = wrapLetter(message, (line) => width(line) <= 5);
    expect(lines.join('')).toBe(message);
    for (const line of lines) {
      expect(width(line)).toBeLessThanOrEqual(5);
      expect(line).not.toMatch(/^[，。！？」]|「$/u);
    }
  });

  it('prefers spaces between words, splitting only a word longer than the available line', () => {
    const lines = wrapLetter('A quiet mug of cocoa', (line) => width(line) <= 6);
    expect(lines).toEqual(['A', 'quiet', 'mug of', 'cocoa']);
    const long = '雪'.repeat(20) + 'Christmas'.repeat(40) + '🎅🏽';
    const wrapped = wrapLetter(long, (line) => width(line) <= 12);
    expect(wrapped.join('')).toBe(long);
    expect(wrapped.every((line) => width(line) <= 12)).toBe(true);
  });
});

it('retains every row in order, including one message longer than a mobile canvas', () => {
  const rows = Array.from({ length: 500 }, (_, i) => String(i));
  const pages = paginateChat(
    [
      { speaker: 'guest', text: rows.join('\n') },
      { speaker: 'santa', text: 'last' },
    ],
    (s) => s.split('\n'),
  );
  expect(pages.length).toBeGreaterThan(1);
  expect(pages.every((p) => p.height + 414 < 8000)).toBe(true);
  expect(pages.flatMap((p) => p.messages.flatMap((m) => m.rows))).toEqual([...rows, 'last']);
});
