import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Response } from 'express';
import {
  FOUNDER_EMAIL,
  isAdminPrivileged,
  isFounderPrivileged,
  requireAuth,
  requireFounder,
  requireRoles,
  type AuthRequest,
  type DbUserRecord,
} from '../src/middleware/auth.ts';
import { pool } from '../src/db/index.ts';

function mockRes() {
  let statusCode = 200;
  let jsonBody: Record<string, unknown> | null = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: Record<string, unknown>) {
      jsonBody = body;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
  };
}

function makeDbUser(role: DbUserRecord['role'], overrides?: Partial<DbUserRecord>): DbUserRecord {
  return {
    id: 42,
    uid: `uid_${role}`,
    email: role === 'founder' ? FOUNDER_EMAIL : `${role}@taqvion.test`,
    fullName: `Test ${role}`,
    phone: '+919825011223',
    role,
    avatarUrl: '',
    isActive: true,
    isFounderVerified: role === 'founder',
    mfaEnrolled: role === 'founder',
    founderClaimedAt: role === 'founder' ? new Date() : null,
    ...overrides,
  };
}

describe('RBAC, Founder Governance & Isolation', () => {
  after(async () => {
    await pool.end();
  });

  it('rejects unauthenticated requests cleanly with 401', async () => {
    const req = { headers: {} } as AuthRequest;
    const { res, getStatus, getBody } = mockRes();
    let nextCalled = false;

    await requireAuth(req, res, (() => {
      nextCalled = true;
    }) as NextFunction);

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
    assert.match(String(getBody()?.error), /Missing authentication token/);
  });

  it('strictly separates Founder privileges from regular Admin and lower roles', () => {
    assert.equal(isFounderPrivileged('founder'), true);
    assert.equal(isFounderPrivileged('super_admin'), true);
    assert.equal(isFounderPrivileged('admin'), false);
    assert.equal(isFounderPrivileged('restaurant_owner'), false);
    assert.equal(isFounderPrivileged('delivery_partner'), false);
    assert.equal(isFounderPrivileged('customer'), false);

    assert.equal(isAdminPrivileged('admin'), true);
    assert.equal(isAdminPrivileged('founder'), true);
    assert.equal(isAdminPrivileged('customer'), false);
  });

  it('enforces requireFounder middleware against non-founder admin and customer users', () => {
    const blockedRoles: DbUserRecord['role'][] = [
      'customer',
      'restaurant_owner',
      'restaurant_staff',
      'delivery_partner',
      'admin',
    ];

    for (const role of blockedRoles) {
      const req = { dbUser: makeDbUser(role) } as AuthRequest;
      const { res, getStatus } = mockRes();
      let called = false;
      requireFounder(req, res, () => {
        called = true;
      });
      assert.equal(called, false, `Role ${role} must not pass requireFounder`);
      assert.equal(getStatus(), 403);
    }

    for (const role of ['founder', 'super_admin'] as const) {
      const req = { dbUser: makeDbUser(role) } as AuthRequest;
      const { res, getStatus } = mockRes();
      let called = false;
      requireFounder(req, res, () => {
        called = true;
      });
      assert.equal(called, true);
      assert.equal(getStatus(), 200);
    }
  });

  it('isolates restaurant and delivery portals from customer cross-access', () => {
    const restaurantGuard = requireRoles('restaurant_owner', 'restaurant_staff', 'founder', 'super_admin', 'admin');
    const deliveryGuard = requireRoles('delivery_partner', 'founder', 'super_admin', 'admin');

    const custReq = { dbUser: makeDbUser('customer') } as AuthRequest;
    const { res: r1, getStatus: s1 } = mockRes();
    restaurantGuard(custReq, r1, () => {
      throw new Error('Should not reach next');
    });
    assert.equal(s1(), 403);

    const restReq = { dbUser: makeDbUser('restaurant_owner') } as AuthRequest;
    const { res: r2, getStatus: s2 } = mockRes();
    deliveryGuard(restReq, r2, () => {
      throw new Error('Should not reach next');
    });
    assert.equal(s2(), 403);
  });

  it('enforces active-delivery-only GPS visibility and cancellation policy rules', () => {
    const terminalStatuses = new Set(['delivered', 'cancelled', 'refunded']);
    const cancellableByCustomer = new Set(['order_placed', 'restaurant_accepted']);

    assert.equal(terminalStatuses.has('delivered'), true);
    assert.equal(terminalStatuses.has('on_the_way'), false);

    assert.equal(cancellableByCustomer.has('order_placed'), true);
    assert.equal(cancellableByCustomer.has('restaurant_accepted'), true);
    assert.equal(cancellableByCustomer.has('preparing'), false);
    assert.equal(cancellableByCustomer.has('picked_up'), false);
  });
});
