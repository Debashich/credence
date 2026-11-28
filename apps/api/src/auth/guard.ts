import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@credence/shared';

export interface Actor {
  id: string;
  role: Role;
}

export const guard =
  (...roles: Role[]): RequestHandler =>
  (req, res, next) => {
    try {
      const token = req.headers.authorization?.replace('Bearer ', '') ?? '';
      const { id, role } = jwt.verify(token, process.env.JWT_SECRET!, {
        algorithms: ['HS256'],
      }) as Actor;
      if (roles.length && !roles.includes(role)) {
        return void res.status(403).json({ error: 'Wrong role' });
      }
      res.locals.actor = { id, role } satisfies Actor;
      next();
    } catch {
      res.status(401).json({ error: 'Sign in again' });
    }
  };
