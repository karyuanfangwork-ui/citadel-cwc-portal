import type { PrismaClient } from '@prisma/client';
import { activateRetainedUsers, assertLocalTarget, RETAINED_USER_EMAILS } from '../../scripts/activate-retained-test-users';

const rows: { email: string; isActive: boolean }[] = RETAINED_USER_EMAILS.map((email: string, index: number) => ({ email, isActive: index === 0 }));

function mockDb() {
  const user = {
    findMany: jest.fn().mockResolvedValue(rows),
    updateMany: jest.fn().mockResolvedValue({ count: rows.length - 1 }),
  };
  const tx = { user };
  return {
    user,
    $queryRaw: jest.fn().mockResolvedValue([{ database: 'help_center' }]),
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
}

describe('restored-local retained-user activation', () => {
  it('rejects production mode, non-loopback hosts, and other database names before connecting', () => {
    const url = 'postgresql://user:pass@localhost:5432/help_center';
    expect(() => assertLocalTarget(url, 'production')).toThrow();
    expect(() => assertLocalTarget('postgresql://user:pass@prod.example:5432/help_center', 'development')).toThrow();
    expect(() => assertLocalTarget('postgresql://user:pass@localhost:5432/other', 'development')).toThrow();
    expect(() => assertLocalTarget(undefined, 'development')).toThrow();
    expect(() => assertLocalTarget(url, 'development')).not.toThrow();
    expect(() => assertLocalTarget('postgresql://user:pass@127.0.0.1:5432/help_center', 'development')).not.toThrow();
  });

  it('allows the public schema but refuses connection target overrides', () => {
    const local = 'postgresql://localhost:5432/help_center?schema=public';
    expect(() => assertLocalTarget(local, 'development')).not.toThrow();
    for (const option of ['host=other.example', '%68ost=other.example', 'port=5433', 'schema=other']) {
      expect(() => assertLocalTarget(`${local}&${option}`, 'development')).toThrow();
    }
  });

  it('refuses ambiguous case variants before activation', async () => {
    const db = mockDb();
    db.user.findMany.mockResolvedValue([...rows, { ...rows[0], email: rows[0].email.toUpperCase() }]);
    await expect(activateRetainedUsers(db as unknown as PrismaClient, true)).rejects.toThrow(/ambiguous/i);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('previews only allowlisted users without writing', async () => {
    const db = mockDb();
    const result = await activateRetainedUsers(db as unknown as PrismaClient, false);
    expect(result).toEqual({ mode: 'dry-run', database: 'help_center', alreadyActive: ['admin@test.local'], toActivate: RETAINED_USER_EMAILS.slice(1), missing: [] });
    expect(db.user.updateMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('refuses an incomplete restore without writes', async () => {
    const db = mockDb();
    db.user.findMany.mockResolvedValue(rows.slice(1));
    await expect(activateRetainedUsers(db as unknown as PrismaClient, true)).rejects.toThrow('admin@test.local');
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('updates only inactive allowlisted users and verifies the readback', async () => {
    const db = mockDb();
    db.user.findMany.mockResolvedValueOnce(rows).mockResolvedValueOnce(rows).mockResolvedValueOnce(rows.map(row => ({ ...row, isActive: true })));
    const result = await activateRetainedUsers(db as unknown as PrismaClient, true);
    expect(result.mode).toBe('apply');
    expect(result.toActivate).toEqual(RETAINED_USER_EMAILS.slice(1));
    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: { email: { in: RETAINED_USER_EMAILS.slice(1), mode: 'insensitive' }, isActive: false },
      data: { isActive: true },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('is idempotent when all retained users are already active', async () => {
    const db = mockDb();
    db.user.findMany.mockResolvedValue(rows.map(row => ({ ...row, isActive: true })));
    db.user.updateMany.mockResolvedValue({ count: 0 });
    const result = await activateRetainedUsers(db as unknown as PrismaClient, true);
    expect(result).toMatchObject({ mode: 'apply', toActivate: [], updated: 0 });
    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: { email: { in: [], mode: 'insensitive' }, isActive: false },
      data: { isActive: true },
    });
  });

  it('rolls back when the update count differs from the preview', async () => {
    const db = mockDb();
    db.user.updateMany.mockResolvedValue({ count: 1 });
    await expect(activateRetainedUsers(db as unknown as PrismaClient, true)).rejects.toThrow('Update count mismatch');
  });

  it('refuses a changed database identity', async () => {
    const db = mockDb();
    db.$queryRaw.mockResolvedValue([{ database: 'another_database' }]);
    await expect(activateRetainedUsers(db as unknown as PrismaClient, false)).rejects.toThrow('Database identity mismatch');
    expect(db.user.findMany).not.toHaveBeenCalled();
  });
});
