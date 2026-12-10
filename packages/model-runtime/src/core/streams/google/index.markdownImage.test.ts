import type { GenerateContentResponse } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';

import { createReadableStream, readStreamChunk } from '../utils';
import { GoogleGenerativeAIStream } from './index';

const streamResponse = (text: string) =>
  ({ candidates: [{ content: { parts: [{ text }] } }] }) as GenerateContentResponse;

describe('SMai Gemini chat images', () => {
  it.each([
    { fragments: ['Before ![image](data:image/jpeg;base64,/9j/2Q==) after'] },
    { fragments: ['Before !', '[image](data:im', 'age/jpeg;base64,/9j/', '2Q==) after'] },
  ])('converts Markdown image text into an uploadable image part', async ({ fragments }) => {
    const onContentPart = vi.fn();
    const stream = GoogleGenerativeAIStream(
      createReadableStream([
        ...fragments.map(streamResponse),
        { candidates: [{ finishReason: 'STOP' }] } as GenerateContentResponse,
      ]),
      {
        callbacks: { onContentPart },
        payload: { model: 'gemini-nano-banana-3', provider: 'smai' },
      },
    );

    const events = (await readStreamChunk(stream)).join('');

    expect(onContentPart).toHaveBeenCalledExactlyOnceWith({
      content: '/9j/2Q==',
      mimeType: 'image/jpeg',
      partType: 'image',
      thoughtSignature: undefined,
    });
    expect(events).toContain('Before ');
    expect(events).toContain(' after');
    expect(events).not.toContain('data:image');
    expect(events).toContain('event: stop');
  });
});
