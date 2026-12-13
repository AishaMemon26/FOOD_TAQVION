import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, ne } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRole =
  | 'customer'
  | 'restaurant_owner'
  | 'restaurant_staff'
  | 'delivery_partner'
  | 'admin'
  | 'super_admin'
  | 'founder';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  avatarUrl: string;
  isActive: boolean;
  isFounderVerified: boolean;
  mfaEnrolled: boolean;
  founderClaimedAt: Date | null;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUserRecord;
}

export const FOUNDER_EMAIL = (process.env['FOUNDER_ADMIN_EMAIL'] || 'faridamemon231@gmail.com')
  .trim()
  .toLowerCase();

export function isFounderPrivileged(role: string): boolean {
  return role === 'founder' || role === 'super_admin';
}

export function isAdminPrivileged(role: string): boolean {
  return role === 'founder' || role === 'super_admin' || role === 'admin';
}

export async function syncFirebaseUserToDb(decoded: DecodedIdToken): Promise<DbUserRecord> {
  const email = (decoded.email ?? '').trim().toLowerCase();
  const phone = (decoded.phone_number ?? '').trim();
  const displayName = decoded.name || email.split('@')[0] || phone || 'Taqvion User';
  const avatarUrl = decoded.picture || '';
  const hasMfa = Boolean(decoded.firebase?.sign_in_second_factor);
  const matchesFounderEmail = Boolean(email && decoded.email_verified && email === FOUNDER_EMAIL);

  let allowFounderBootstrap = false;
  if (matchesFounderEmail) {
    // Ensure a single verified Founder identity claims the platform, preventing duplicate UID hijacking
    const otherVerifiedFounder = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.isFounderVerified, true), ne(users.uid, decoded.uid)))
      .limit(1);
    allowFounderBootstrap = otherVerifiedFounder.length === 0;
  }

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    const nextRole: UserRole = allowFounderBootstrap ? 'founder' : (row.role as UserRole);
    const nextFounderVerified = allowFounderBootstrap ? true : row.isFounderVerified;
    const nextMfaEnrolled = hasMfa || row.mfaEnrolled;
    const nextClaimedAt = allowFounderBootstrap
      ? (row.founderClaimedAt ?? new Date())
      : row.founderClaimedAt;

    const updated = await db
      .update(users)
      .set({
        email: email || row.email,
        phone: row.phone || phone,
        fullName: row.fullName || displayName,
        avatarUrl: row.avatarUrl || avatarUrl,
        role: nextRole,
        isFounderVerified: nextFounderVerified,
        mfaEnrolled: nextMfaEnrolled,
        founderClaimedAt: nextClaimedAt,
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
      isFounderVerified: finalRow.isFounderVerified,
      mfaEnrolled: finalRow.mfaEnrolled,
      founderClaimedAt: finalRow.founderClaimedAt,
    };
  }

  const fallbackEmail = email || `${decoded.uid}@taqvion.local`;
  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email: fallbackEmail,
      phone,
      fullName: displayName,
      avatarUrl,
      role: allowFounderBootstrap ? 'founder' : 'customer',
      isActive: true,
      isFounderVerified: allowFounderBootstrap,
      mfaEnrolled: hasMfa,
      founderClaimedAt: allowFounderBootstrap ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: fallbackEmail,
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
    isFounderVerified: row.isFounderVerified,
    mfaEnrolled: row.mfaEnrolled,
    founderClaimedAt: row.founderClaimedAt,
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

export const requireFounder = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!isFounderPrivileged(req.dbUser.role)) {
    res.status(403).json({
      error: 'Forbidden: This action is restricted exclusively to the authorized TAQVION Founder.',
    });
    return;
  }
  next();
};
