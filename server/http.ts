import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';

export type Role = 'admin' | 'staff';
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string | number>;
  constructor(status: number, code: string, message?: string, details?: Record<string, string | number>) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface Ctx {
  req: VercelRequest;
  res: VercelResponse;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
  ip: string;
  user: SessionUser | null;
}

export interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  pattern: string;
  auth?: boolean;
  roles?: Role[];
  handler: (ctx: Ctx) => Promise<unknown>;
}

export function clientIp(req: VercelRequest): string {
  const xff = req.headers['x-forwarded-for'];
  const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
  return first || req.socket?.remoteAddress || 'unknown';
}

export function sendError(res: VercelResponse, err: unknown): void {
  if (res.headersSent) return;
  if (err instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'validation_failed',
        message: 'Validation failed',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  console.error('Unhandled API error', err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error' } });
}
