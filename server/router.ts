import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSessionUser } from './auth';
import { clientIp, HttpError, sendError, type Route } from './http';
import { authRoutes } from './routes/auth';
import { customerRoutes } from './routes/customers';
import { dashboardRoutes } from './routes/dashboard';
import { expenseRoutes } from './routes/expenses';
import { fileRoutes } from './routes/files';
import { inventoryRoutes } from './routes/inventory';
import { metaRoutes } from './routes/meta';
import { orderRoutes } from './routes/orders';
import { productRoutes } from './routes/products';
import { purchaseRoutes } from './routes/purchases';
import { reportRoutes } from './routes/reports';
import { settingsRoutes } from './routes/settings';
import { socialRoutes } from './routes/social';
import { supplierRoutes } from './routes/suppliers';
import { userRoutes } from './routes/users';
import { systemRoutes } from './routes/system';

// Later phases add their route modules here (products, inventory, orders, ...).
const routes: Route[] = [...systemRoutes, ...authRoutes, ...productRoutes, ...inventoryRoutes, ...fileRoutes, ...customerRoutes, ...orderRoutes, ...supplierRoutes, ...purchaseRoutes, ...expenseRoutes, ...settingsRoutes, ...userRoutes, ...reportRoutes, ...dashboardRoutes, ...metaRoutes, ...socialRoutes];
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function match(pattern: string, segments: string[]): Record<string, string> | null {
  const parts = pattern.split('/');
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const seg = segments[i]!;
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(seg);
    else if (part !== seg) return null;
  }
  return params;
}

export async function dispatch(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const method = (req.method ?? 'GET').toUpperCase();

    let pathMatched = false;
    let found: { route: Route; params: Record<string, string> } | undefined;
    for (const route of routes) {
      const params = match(route.pattern, segments);
      if (!params) continue;
      pathMatched = true;
      if (route.method === method) {
        found = { route, params };
        break;
      }
    }
    if (!found) throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'method_not_allowed' : 'not_found');

    // CSRF defence-in-depth (cookie is also SameSite=Strict): a custom header cannot be sent cross-site without CORS.
    if (MUTATING.has(method) && req.headers['x-bfg-client'] !== 'web') throw new HttpError(403, 'csrf_rejected');

    const user = await getSessionUser(req);
    if (found.route.auth && !user) throw new HttpError(401, 'unauthorized');
    if (found.route.roles && (!user || !found.route.roles.includes(user.role))) throw new HttpError(403, 'forbidden');

    const data = await found.route.handler({
      req,
      res,
      params: found.params,
      query: url.searchParams,
      body: req.body as unknown,
      ip: clientIp(req),
      user,
    });
    if (!res.writableEnded) res.json({ data: data ?? null });
  } catch (err) {
    sendError(res, err);
  }
}
