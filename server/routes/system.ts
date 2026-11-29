import { getDb } from '../db';
import type { Route } from '../http';

export const systemRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'health',
    handler: async () => {
      await (await getDb()).command({ ping: 1 });
      return { status: 'ok', time: new Date().toISOString() };
    },
  },
];
