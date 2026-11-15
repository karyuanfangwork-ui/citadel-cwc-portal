import { AppError } from '../middleware/error.middleware';

/** An enabled flag is insufficient: only explicitly designated administrators may act. */
export function assertHistoricalHrCeoOperator(id: string, role: 'AUTHORIZER' | 'EXECUTOR') {
  const configured = process.env[`HR_HISTORICAL_CEO_${role}_IDS`];
  const ids = configured?.split(',').map(value => value.trim()) ?? [];
  if (!ids.length || ids.some(value => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) ||
      !ids.includes(id)) {
    throw new AppError('Designated historical HR CEO operator required', 403);
  }
}
