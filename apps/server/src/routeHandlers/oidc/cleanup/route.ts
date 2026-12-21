import { getUserAuth } from '@lobechat/utils/server';
import debug from 'debug';

import { OIDCCleanupModel } from '@/database/models/oidcCleanup';
import { serverDB } from '@/database/server';

const log = debug('lobe-oidc:cleanup');

/**
 * Allowed OIDC clients that can request cleanup
 * Only native clients (desktop, mobile) need this cleanup mechanism
 */
const ALLOWED_CLIENTS = new Set(['lobehub-desktop', 'lobehub-mobile']);

/**
 * POST /oidc/cleanup
 * Clean up the current user’s OIDC data for a specific client before new authorization
 *
 * This endpoint is called by native clients (desktop/mobile) before initiating
 * a new OAuth authorization flow. It removes stale grants, tokens, and codes
 * that may cause "accountId mismatch" errors when the user has switched accounts
 * on the web.
 *
 * Body: { clientId: string }
 */
export async function POST(request: Request) {
  log('Received POST request for /oidc/cleanup');

  try {
    const { userId } = await getUserAuth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

    const { clientId } = (await request.json().catch(() => null)) ?? {};

    if (typeof clientId !== 'string' || !clientId) {
      log('Missing clientId in request body');
      return Response.json({ error: 'clientId is required' }, { status: 400 });
    }

    // Only allow cleanup for known native clients
    if (!ALLOWED_CLIENTS.has(clientId)) {
      log('Cleanup rejected for unknown client: %s', clientId);
      return Response.json({ error: 'Invalid client' }, { status: 403 });
    }

    log('Cleaning up OIDC data for client: %s', clientId);

    const cleanupModel = new OIDCCleanupModel(serverDB);
    const result = await cleanupModel.cleanupForClient(clientId, userId);

    log('Cleanup completed: %O', result);

    return Response.json({
      cleaned: result,
      success: true,
    });
  } catch (error) {
    log('Error during OIDC cleanup: %O', error);

    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}
