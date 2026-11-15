import { AppError } from '../middleware/error.middleware';

/** Fail closed if a maintenance command is pointed at another database. */
export async function assertHistoricalHrCeoDatabase(tx: { $queryRaw: (query: TemplateStringsArray) => Promise<Array<{ name: string; systemIdentifier: string }>> }) {
  // The server identifier is independent of DATABASE_URL. It must be captured
  // during the approved preflight and explicitly configured before enabling writes.
  const rows = await tx.$queryRaw`SELECT current_database() AS name, system_identifier::text AS "systemIdentifier" FROM pg_control_system()`;
  const expectedIdentifier = process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
  let productionEndpoint = false;
  try {
    const url = new URL(process.env.DATABASE_URL ?? '');
    productionEndpoint = url.protocol === 'postgresql:' && url.hostname === 'postgres' &&
      (url.port === '5432' || url.port === '') && url.pathname === '/help_center';
  } catch {
    // An absent/malformed connection string must never enable maintenance.
  }
  if (!expectedIdentifier || !/^\d{10,20}$/.test(expectedIdentifier) || rows.length !== 1 ||
    rows[0].systemIdentifier !== expectedIdentifier || !(
    (process.env.NODE_ENV === 'production' && productionEndpoint && rows[0].name === 'help_center') ||
    (process.env.NODE_ENV === 'test' && rows[0].name === 'help_center_hr_release_review_20261115')
  )) {
    throw new AppError('Historical HR CEO maintenance database identity mismatch', 503);
  }
}
