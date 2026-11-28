import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../db.js';
import { Limiter } from './limiter.js';

export const auth = Router();

export const LoginSchema = z
  .object({
    email: z.string().email().max(120),
    password: z.string().min(1).max(72), // bcrypt ignores bytes past 72
  })
  .strict();

const FIFTEEN_MIN = 15 * 60_000;
export const perAccount = new Limiter(5, FIFTEEN_MIN);
export const perIp = new Limiter(50, FIFTEEN_MIN);

auth.post('/login', async (req, res) => {
  const body = LoginSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid request' });
  const email = body.data.email.toLowerCase();
  const key = `${req.ip}|${email}`;
  if (!perIp.take(req.ip ?? '') || !perAccount.take(key)) {
    return void res.status(429).json({ error: 'Too many attempts. Try later.' });
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(body.data.password, user.passwordHash))) {
    return void res.status(401).json({ error: 'Wrong email or password' });
  }
  perAccount.clear(key);
  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '8h' },
  );
  res.json({ token, role: user.role });
});
