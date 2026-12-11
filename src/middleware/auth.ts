import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRole =
  | 'customer'
  | 'restaurant_owner'
  | 'restaurant_staff'
  | 'delivery_partner'
  | 'admin'
  | 'super_admin';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  avatarUrl: string;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUserRecord;
}

const FOUNDER_EMAIL = (process.env['FOUNDER_ADMIN_EMAIL'] || 'faridamemon231@gmail.com')
  .trim()
  .toLowerCase();

export async function syncFirebaseUserToDb(decoded: DecodedIdToken): Promise<DbUserRecord> {
  const email = (decoded.email ?? '').trim().toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'Taqvion User';
  const avatarUrl = decoded.picture || '';
  const isFounder = Boolean(email && decoded.email_verified && email === FOUNDER_EMAIL);

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    const nextRole = isFounder ? 'super_admin' : (row.role as UserRole);
    const updated = await db
      .update(users)
      .set({
        email: email || row.email,
        fullName: row.fullName || displayName,
        avatarUrl: row.avatarUrl || avatarUrl,
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, row.id))
      .returning();

    const finalRow = updated[0] || row;
    return {
      id: finalRow.id,
      uid: finalRow.uid,
      email: finalRow.email,
      fullName: finalRow.fullName,
      phone: finalRow.phone,
      role: finalRow.role as UserRole,
      avatarUrl: finalRow.avatarUrl,
      isActive: finalRow.isActive,
    };
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email: email || `${decoded.uid}@taqvion.local`,
      fullName: displayName,
      avatarUrl,
      role: isFounder ? 'super_admin' : 'customer',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: email || `${decoded.uid}@taqvion.local`,
        updatedAt: new Date(),
      },
    })
    .returning();

  const row = inserted[0];
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    role: row.role as UserRole,
    avatarUrl: row.avatarUrl,
    isActive: row.isActive,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUserToDb(decoded);
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Account is suspended. Contact TAQVION FOOD support.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

export const requireRoles = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions for this portal' });
      return;
    }
    next();
  };
};
