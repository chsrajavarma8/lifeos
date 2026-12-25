import type { NextFunction, Request, Response } from 'express';

/** Express 5 forwards rejected promises already; this keeps handler typing tidy. */
export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);
