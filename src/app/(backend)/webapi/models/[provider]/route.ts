import { AgentRuntimeErrorType, type ChatCompletionErrorPayload } from '@lobechat/model-runtime';
import { ChatErrorType } from '@lobechat/types';
import { isCustomProviderId } from 'model-bank/modelProvider';
import { NextResponse } from 'next/server';

import { checkAuth } from '@/app/(backend)/middleware/auth';
import { withNoStore } from '@/app/(backend)/middleware/cacheControl';
import { initModelRuntimeForRequest } from '@/server/modules/AgentRuntime/llmRelay/oneShot';
import { runRouteWithLlmRelayRequest } from '@/server/modules/AgentRuntime/llmRelay/requestScope';
import { createErrorResponse } from '@/utils/errorResponse';

import { resolveValidWorkspaceIdFromRequest } from '../../_utils/workspace';

const getMessageFromError = (error: unknown): string | undefined => {
  if (error === null || error === undefined) return;
  if (typeof error === 'string') return error;

  if (error instanceof Error) {
    if (error.cause instanceof Error && error.cause.message) return error.cause.message;
    return error.message;
  }

  if (typeof error !== 'object') return;

  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' ? message : undefined;
};

const createModelListErrorResponse = (provider: string, e: unknown) => {
  // Upstream errors can echo Authorization headers or a rejected API key.
  if (isCustomProviderId(provider)) {
    const failure = e as Partial<ChatCompletionErrorPayload> | null;
    if (failure?.errorType === ChatErrorType.BadRequest) {
      return createErrorResponse(ChatErrorType.BadRequest, {
        message:
          getMessageFromError(failure.error) === 'Invalid provider baseURL'
            ? 'Invalid provider baseURL'
            : 'Invalid provider request.',
        provider,
      });
    }
    const invalidKey = failure?.errorType === AgentRuntimeErrorType.InvalidProviderAPIKey;
    return createErrorResponse(
      invalidKey ? AgentRuntimeErrorType.InvalidProviderAPIKey : ChatErrorType.InternalServerError,
      {
        message: 'Unable to fetch provider models.',
        provider,
      },
    );
  }
  let error = e;
  let errorType: ChatCompletionErrorPayload['errorType'] = ChatErrorType.InternalServerError;
  let rest: Partial<ChatCompletionErrorPayload> = {};

  if (e && typeof e === 'object') {
    const {
      error: errorContent,
      errorType: payloadErrorType,
      ...payloadRest
    } = e as Partial<ChatCompletionErrorPayload>;

    error = errorContent || e;
    errorType = payloadErrorType || errorType;
    rest = payloadRest;
  }

  console.error(`Route: [${provider}] ${errorType}:`, error);

  return createErrorResponse(errorType, {
    error,
    ...rest,
    message: getMessageFromError(error) || getMessageFromError(e) || rest.message,
    provider,
  });
};

// A device-only provider is relayed through the requesting tab, which can take
// the whole one-shot relay window (240 s).
export const maxDuration = 300;

const getProviderModels = checkAuth(async (req, { params, userId, serverDB }) => {
  const provider = (await params)!.provider!;

  try {
    const workspaceId = await resolveValidWorkspaceIdFromRequest({ req, serverDB, userId });

    // A provider only the user's device reaches lists its models through the
    // requesting tab (one-shot relay).
    return await runRouteWithLlmRelayRequest(req, userId, async () => {
      // Read user's provider config from database
      const agentRuntime = await initModelRuntimeForRequest(serverDB, userId, provider, {
        workspaceId,
      });

      const list = await agentRuntime.models();

      return NextResponse.json(list);
    });
  } catch (e) {
    return createModelListErrorResponse(provider, e);
  }
});

// The model list is fetched with the caller's provider credentials: never cache it.
export const GET = async (...args: Parameters<typeof getProviderModels>) =>
  withNoStore(await getProviderModels(...args));
