import { and, eq } from 'drizzle-orm';

import {
  oidcAccessTokens,
  oidcAuthorizationCodes,
  oidcGrants,
  oidcRefreshTokens,
} from '../schemas';
import type { LobeChatDatabase } from '../type';

export class OIDCCleanupModel {
  private db: LobeChatDatabase;

  constructor(db: LobeChatDatabase) {
    this.db = db;
  }

  /**
   * Clean up only the authenticated user’s data for a specific client
   * This is called before a new authorization flow to ensure clean state
   * and prevent account mismatch errors when switching accounts
   *
   * @param clientId The OIDC client ID (e.g., 'lobehub-desktop')
   * @param userId The owner of the current session
   * @returns Count of deleted records for each table
   */
  cleanupForClient = async (clientId: string, userId: string) => {
    const results = {
      accessTokens: 0,
      authCodes: 0,
      grants: 0,
      refreshTokens: 0,
    };

    // Delete grants for this client
    const grantsResult = await this.db
      .delete(oidcGrants)
      .where(and(eq(oidcGrants.clientId, clientId), eq(oidcGrants.userId, userId)));
    results.grants = grantsResult.rowCount || 0;

    // Delete refresh tokens for this client
    const refreshResult = await this.db
      .delete(oidcRefreshTokens)
      .where(and(eq(oidcRefreshTokens.clientId, clientId), eq(oidcRefreshTokens.userId, userId)));
    results.refreshTokens = refreshResult.rowCount || 0;

    // Delete access tokens for this client
    const accessResult = await this.db
      .delete(oidcAccessTokens)
      .where(and(eq(oidcAccessTokens.clientId, clientId), eq(oidcAccessTokens.userId, userId)));
    results.accessTokens = accessResult.rowCount || 0;

    // Delete authorization codes for this client
    const authCodesResult = await this.db
      .delete(oidcAuthorizationCodes)
      .where(
        and(
          eq(oidcAuthorizationCodes.clientId, clientId),
          eq(oidcAuthorizationCodes.userId, userId),
        ),
      );
    results.authCodes = authCodesResult.rowCount || 0;

    return results;
  };
}
