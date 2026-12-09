import type { PipelineContext } from '../types';
import { StaleToolResultTrimProcessor } from './StaleToolResultTrim';

export const previousTurnMessage = (createdAt: string) => ({
  content: 'previous turn done',
  createdAt,
  id: 'prev',
  role: 'assistant',
});

export const createContext = (messages: any[]): PipelineContext => ({
  initialState: { messages: [] },
  isAborted: false,
  messages,
  metadata: {},
});

export const toolMessage = (
  identifier: string,
  apiName: string,
  content: string,
  overrides?: Record<string, unknown>,
) => ({
  content,
  id: `tool-${apiName}-${Math.random()}`,
  plugin: { apiName, identifier },
  role: 'tool',
  tool_call_id: `call-${apiName}`,
  ...overrides,
});

export const readFileResult = (path: string, content: string, loc?: [number, number]) =>
  toolMessage('lobe-local-system', 'readFile', content, {
    plugin: {
      apiName: 'readFile',
      // Canonical wire shape: arguments arrive as the serialized JSON string
      // from the model's tool call, not a parsed object.
      arguments: JSON.stringify({ loc, path }),
      identifier: 'lobe-local-system',
    },
    pluginState: { loc, path },
  });

export const writeFileResult = (path: string) =>
  toolMessage('lobe-local-system', 'writeFile', `Successfully wrote to ${path}`, {
    plugin: {
      apiName: 'writeFile',
      arguments: JSON.stringify({ path }),
      identifier: 'lobe-local-system',
    },
    pluginState: { path, success: true },
  });

// Tail padding that keeps the trim window away from the messages under test.
export const recencyPadding = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    content: `recent ${i}`,
    id: `pad-${i}`,
    role: 'assistant',
    tool_call_id: undefined,
  }));

export const createProcessor = () =>
  new StaleToolResultTrimProcessor({ keepRecentMessages: 3, minTotalToolChars: 0 });
