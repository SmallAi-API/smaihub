// Line wrapping for canvas exports (Santa chat images). Prefer an entire
// word and keep punctuation next to the text it belongs to.
const word = /[\p{Script=Latin}\d'’]/u;
const canBreak = (left: string, right: string) =>
  !/[「『“‘（《【(]/u.test(left) &&
  !/[」』”’）》】、，。！？：；…,.!?:;)]/u.test(right) &&
  !(word.test(left) && word.test(right));

export const wrapLetter = (body: string, fits: (text: string) => boolean) => {
  const lines: string[] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const paragraph of body.replaceAll('\r\n', '\n').split('\n')) {
    const chars = Array.from(segmenter.segment(paragraph), ({ segment }) => segment);
    if (!chars.length) lines.push('');
    for (let start = 0; start < chars.length;) {
      let end = start + 1;
      let line = chars[start];
      while (end < chars.length && fits(line + chars[end])) line += chars[end++];
      if (end < chars.length) {
        let split = end;
        while (split > start && !canBreak(chars[split - 1], chars[split])) split--;
        // Unbroken text longer than one line must still make progress.
        if (split > start) end = split;
      }
      lines.push(chars.slice(start, end).join('').trimEnd());
      start = end;
      while (chars[start] === ' ') start++;
    }
  }
  return lines;
};
