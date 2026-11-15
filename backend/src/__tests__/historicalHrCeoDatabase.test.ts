import { assertHistoricalHrCeoDatabase } from '../services/historicalHrCeoDatabase';

const originalUrl = process.env.DATABASE_URL;
const originalNodeEnv = process.env.NODE_ENV;
const originalSystemId = process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
const systemIdentifier = '7630663752696897570';
const tx = (name: string, identity = systemIdentifier) => ({ $queryRaw: jest.fn(async () => [{ name, systemIdentifier: identity }]) });

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
  if (originalSystemId === undefined) delete process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
  else process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID = originalSystemId;
  if (originalUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalUrl;
});

test('production requires the exact configured endpoint and actual database name', async () => {
  process.env.NODE_ENV = 'production';
  process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID = systemIdentifier;
  process.env.DATABASE_URL = 'postgresql://unused:unused@postgres:5432/help_center?schema=public';
  await expect(assertHistoricalHrCeoDatabase(tx('help_center'))).resolves.toBeUndefined();
  await expect(assertHistoricalHrCeoDatabase(tx('other'))).rejects.toMatchObject({ statusCode: 503 });
  process.env.DATABASE_URL = 'postgresql://unused:unused@localhost:5432/help_center';
  await expect(assertHistoricalHrCeoDatabase(tx('help_center'))).rejects.toMatchObject({ statusCode: 503 });
  process.env.DATABASE_URL = 'postgresql://unused:unused@postgres:5432/help_center';
  await expect(assertHistoricalHrCeoDatabase(tx('help_center', '1234567890123456789'))).rejects.toMatchObject({ statusCode: 503 });
  delete process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID;
  await expect(assertHistoricalHrCeoDatabase(tx('help_center'))).rejects.toMatchObject({ statusCode: 503 });
});

test('only the named isolated test clone is accepted in test mode', async () => {
  process.env.NODE_ENV = 'test';
  process.env.HR_HISTORICAL_CEO_PG_SYSTEM_ID = systemIdentifier;
  await expect(assertHistoricalHrCeoDatabase(tx('help_center_hr_release_review_20261115'))).resolves.toBeUndefined();
  await expect(assertHistoricalHrCeoDatabase(tx('help_center'))).rejects.toMatchObject({ statusCode: 503 });
});
