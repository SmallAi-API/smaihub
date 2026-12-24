import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { authedProcedure, router } from '@/libs/trpc/lambda';
import { serverDatabase } from '@/libs/trpc/lambda/middleware';
import { sendSchema } from '@/server/services/santa/agent';
import { santaMode } from '@/server/services/santa/config';

const santa = authedProcedure.use(serverDatabase).use(async ({ ctx, next }) => {
  if (!santaMode()) throw new TRPCError({ code: 'NOT_FOUND' });
  const { SantaService } = await import('@/server/services/santa');
  const service = new SantaService(ctx.userId, async () => {
    const account = await ctx.serverDB.query.users.findFirst({
      columns: { createdAt: true },
      where: (users, { eq }) => eq(users.id, ctx.userId),
    });
    return account?.createdAt;
  });
  const result = await next({ ctx: { santa: service } });
  if (!result.ok && result.error.code === 'INTERNAL_SERVER_ERROR')
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'UNAVAILABLE' });
  return result;
});

export const santaRouter = router({
  // POST-only so transcripts and redemption codes never go into the query cache.
  read: santa.mutation(({ ctx }) => ctx.santa.read()),
  open: santa.mutation(({ ctx }) => ctx.santa.open()),
  reset: santa
    .input(z.object({ version: z.string().regex(/^\d{1,10}$/) }).strict())
    .mutation(({ ctx, input }) => ctx.santa.reset(input.version)),
  stream: santa.input(sendSchema).mutation(async function* ({ ctx, input }) {
    try {
      const state = yield* ctx.santa.stream(input);
      yield { state };
    } catch (error) {
      yield {
        error:
          error instanceof TRPCError && error.code === 'BAD_REQUEST'
            ? error.message
            : 'UNAVAILABLE',
      };
    }
  }),
  send: santa.input(sendSchema).mutation(({ ctx, input }) => ctx.santa.send(input)),
});
