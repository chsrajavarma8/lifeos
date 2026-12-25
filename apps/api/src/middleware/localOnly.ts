import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Host-header check that blocks DNS-rebinding: only local host names may talk to a single-user server. */
export function localOnly(req: Request, _res: Response, next: NextFunction) {
  const host = (req.headers.host ?? '').toLowerCase();
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]!;
  if (!LOCAL_HOSTS.has(name)) return next(new AppError(403, 'not_local', 'This LIFEOS server only accepts requests from this computer.'));
  next();
}
