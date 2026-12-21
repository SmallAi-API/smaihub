import { serve } from '@upstash/workflow/hono';

import { getServerDB } from '@/database/server';
import { appEnv } from '@/envs/app';
import { qstashClient } from '@/libs/qstash';
import { executeDispatch } from '@/server/services/cronDispatcher';

// The existing hourly QStash schedule posts to this exact URL.
export const cronDispatcher = serve(
  async (context) => context.run('cron:dispatch', async () => executeDispatch(await getServerDB())),
  {
    flowControl: {
      key: 'cron-dispatcher',
      parallelism: 1,
      ratePerSecond: 1,
    },
    qstashClient,
    url: `${appEnv.APP_URL}/api/workflows/cron-dispatcher`,
  },
);
