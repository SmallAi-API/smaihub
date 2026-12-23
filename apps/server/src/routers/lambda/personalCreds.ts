import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { authedProcedure, router } from '@/libs/trpc/lambda';
import { serverDatabase } from '@/libs/trpc/lambda/middleware';
import { approveConnector, previewConnector } from '@/server/services/personalVault/connector';
import {
  createInput,
  credentialId,
  PersonalVaultService,
  updateInput,
} from '@/server/services/personalVault/credentials';
import { usesPersonalVault } from '@/server/services/personalVault/source';

import { isPersonSession } from './_helpers/personSession';

const personalProcedure = authedProcedure.use(serverDatabase).use(async ({ ctx, next }) => {
  if (!isPersonSession(ctx) || !usesPersonalVault(ctx.workspaceId))
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Personal vault unavailable in this session',
    });
  const result = await next({
    ctx: { personalVault: new PersonalVaultService(ctx.serverDB, ctx.userId) },
  });
  // Drizzle exceptions include query parameters. Keep them out of tRPC logs and error responses.
  if (!result.ok && result.error.code === 'INTERNAL_SERVER_ERROR')
    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Personal vault unavailable' });
  return result;
});

const byId = z.strictObject({ id: credentialId });

const request = z.strictObject({ messageId: z.string().min(1).max(256) });

export const personalCredsRouter = router({
  previewConnector: personalProcedure
    .input(request)
    .query(({ ctx, input }) => previewConnector(ctx.serverDB, ctx.userId, input.messageId)),
  approveConnector: personalProcedure
    .input(request.extend({ requestDigest: z.string().regex(/^[a-f0-9]{64}$/) }))
    .mutation(({ ctx, input }) =>
      approveConnector(ctx.serverDB, ctx.userId, input.messageId, input.requestDigest),
    ),
  createKV: personalProcedure
    .input(createInput)
    .mutation(({ ctx, input }) => ctx.personalVault.create(input)),
  delete: personalProcedure
    .input(byId)
    .mutation(({ ctx, input }) => ctx.personalVault.remove(input.id)),
  list: personalProcedure.query(({ ctx }) => ctx.personalVault.list()),
  revoke: personalProcedure
    .input(byId)
    .mutation(({ ctx, input }) => ctx.personalVault.revoke(input.id)),
  update: personalProcedure
    .input(updateInput)
    .mutation(({ ctx, input }) => ctx.personalVault.update(input)),
});
