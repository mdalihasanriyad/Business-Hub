import type { VercelRequest, VercelResponse } from '@vercel/node';
import { dispatch } from '../server/router';

// Single catch-all function: one cold start, one shared MongoDB connection,
// and it stays far below Vercel Hobby's 12-function limit as modules grow.
export default function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  return dispatch(req, res);
}
