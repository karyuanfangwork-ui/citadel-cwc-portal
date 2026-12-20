// Local-only utility: never included in the compiled production backend image.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

export const RETAINED_USER_EMAILS = [
  'admin@test.local',
  'ceo@test.local',
  'cfo@test.local',
  'cto@test.local',
  'finance@test.local',
  'groupceo@test.local',
  'hr@test.local',
  'it2@test.local',
  'it@test.local',
  'john.doe@test.local',
];

const DATABASE_NAME = 'help_center';

type UserState = { email: string; isActive: boolean };
type Plan = { alreadyActive: string[]; toActivate: string[]; missing: string[] };

export function assertLocalTarget(databaseUrl: string | undefined, nodeEnv: string | undefined): void {
  if (nodeEnv === 'production') throw new Error('Refusing to run in production mode');
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      (url.search !== '' && url.search !== '?schema=public') || url.hash !== '' ||
      decodeURIComponent(url.pathname) !== `/${DATABASE_NAME}`) {
    throw new Error(`Refusing non-local or non-${DATABASE_NAME} database target`);
  }
}

function planFor(rows: UserState[]): Plan {
  const byEmail = new Map(rows.map(row => [row.email.toLowerCase(), row]));
  if (byEmail.size !== rows.length) throw new Error('Ambiguous retained account emails');
  return {
    alreadyActive: RETAINED_USER_EMAILS.filter(email => byEmail.get(email)?.isActive),
    toActivate: RETAINED_USER_EMAILS.filter(email => byEmail.has(email) && !byEmail.get(email)?.isActive),
    missing: RETAINED_USER_EMAILS.filter(email => !byEmail.has(email)),
  };
}

export async function activateRetainedUsers(db: PrismaClient, apply: boolean) {
  const [{ database }] = await db.$queryRaw<Array<{ database: string }>>`SELECT current_database() AS database`;
  if (database !== DATABASE_NAME) throw new Error(`Database identity mismatch: expected ${DATABASE_NAME}`);

  const load = (client: Pick<PrismaClient, 'user'>) => client.user.findMany({
    where: { email: { in: RETAINED_USER_EMAILS, mode: 'insensitive' } },
    select: { email: true, isActive: true },
    orderBy: { email: 'asc' },
  });
  const preview = planFor(await load(db));
  if (!apply) return { mode: 'dry-run', database, ...preview };
  if (preview.missing.length) throw new Error(`Missing retained accounts: ${preview.missing.join(', ')}`);

  return db.$transaction(async tx => {
    const plan = planFor(await load(tx as Pick<PrismaClient, 'user'>));
    if (plan.missing.length) throw new Error(`Missing retained accounts: ${plan.missing.join(', ')}`);
    const updated = await tx.user.updateMany({
      where: { email: { in: plan.toActivate, mode: 'insensitive' }, isActive: false },
      data: { isActive: true },
    });
    if (updated.count !== plan.toActivate.length) throw new Error('Update count mismatch; rolling back');
    const after = planFor(await load(tx as Pick<PrismaClient, 'user'>));
    if (after.missing.length || after.toActivate.length) throw new Error('Activation readback failed; rolling back');
    return { mode: 'apply', database, ...plan, updated: updated.count };
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply')) throw new Error('Usage: npx tsx scripts/activate-retained-test-users.ts [--apply]');
  assertLocalTarget(process.env.DATABASE_URL, process.env.NODE_ENV);
  const db = new PrismaClient();
  try {
    console.log(JSON.stringify(await activateRetainedUsers(db, args.includes('--apply')), null, 2));
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
