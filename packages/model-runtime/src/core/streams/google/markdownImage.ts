import type { StreamPartChunkData, StreamProtocolChunk } from '../protocol';

const markdownImage = /!\[[^\]\r\n]*\]\(\s*data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/]+=*)\s*\)/g;
const imageStart = 'data:image/';

const findPartialImage = (text: string) => {
  if (text.endsWith('!')) return text.length - 1;
  const start = text.lastIndexOf('![');
  if (start === -1) return -1;

  const suffix = text.slice(start + 2);
  const endOfAlt = suffix.indexOf(']');
  const alt = endOfAlt === -1 ? suffix : suffix.slice(0, endOfAlt);
  if (/[\r\n]/.test(alt)) return -1;
  if (endOfAlt === -1 || endOfAlt === suffix.length - 1) return start;
  if (suffix[endOfAlt + 1] !== '(') return -1;

  const target = suffix.slice(endOfAlt + 2).trimStart();
  return imageStart.startsWith(target) || (target.startsWith(imageStart) && !target.includes(')'))
    ? start
    : -1;
};

export const createMarkdownImageTransformer = () => {
  let pending: { chunk: StreamProtocolChunk; text: string } | undefined;

  const withText = (chunk: StreamProtocolChunk, text: string): StreamProtocolChunk => ({
    ...chunk,
    data:
      chunk.type === 'content_part'
        ? { ...(chunk.data as StreamPartChunkData), content: text }
        : text,
  });

  const flushPending = (controller: TransformStreamDefaultController<StreamProtocolChunk>) => {
    if (pending) controller.enqueue(withText(pending.chunk, pending.text));
    pending = undefined;
  };

  return new TransformStream<StreamProtocolChunk, StreamProtocolChunk>({
    flush: flushPending,
    transform(chunk, controller) {
      const part = chunk.type === 'content_part' ? (chunk.data as StreamPartChunkData) : undefined;
      const text =
        chunk.type === 'text' && typeof chunk.data === 'string'
          ? chunk.data
          : part?.partType === 'text'
            ? part.content
            : undefined;

      if (typeof text !== 'string') {
        if (chunk.type === 'stop' || chunk.type === 'error' || part) flushPending(controller);
        controller.enqueue(chunk);
        return;
      }
      if (!text) {
        controller.enqueue(chunk);
        return;
      }

      const combined = (pending?.text ?? '') + text;
      const textChunk = part?.thoughtSignature ? chunk : (pending?.chunk ?? chunk);
      pending = undefined;
      let offset = 0;
      for (const image of combined.matchAll(markdownImage)) {
        const before = combined.slice(offset, image.index);
        if (before) controller.enqueue(withText(textChunk, before));
        controller.enqueue({
          data: {
            content: image[2],
            mimeType: image[1],
            partType: 'image',
            thoughtSignature: (textChunk.data as StreamPartChunkData)?.thoughtSignature,
          },
          id: chunk.id,
          type: 'content_part',
        });
        offset = image.index + image[0].length;
      }

      const remainder = combined.slice(offset);
      const partialStart = findPartialImage(remainder);
      if (partialStart !== -1) pending = { chunk: textChunk, text: remainder.slice(partialStart) };
      const visible = partialStart === -1 ? remainder : remainder.slice(0, partialStart);
      if (visible) controller.enqueue(withText(textChunk, visible));
    },
  });
};
