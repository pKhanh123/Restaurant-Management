import { resolveTestDatabaseTarget } from '../../scripts/test-database-guard';

export const SAMPLE_PREFIX = 'SYN-OPS';
export const sampleCode = (kind: string, index: number) => `${SAMPLE_PREFIX}-${kind}-${String(index).padStart(3, '0')}`;

export function operationalSampleTarget(environment: NodeJS.ProcessEnv, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 200) throw new Error('Sample count must be an integer between 1 and 200.');
  const mode = environment.NODE_ENV ?? 'development';
  if (mode !== 'development' && mode !== 'test') throw new Error('Operational samples are restricted to development/test.');
  const raw = mode === 'test' ? resolveTestDatabaseTarget(environment).url : environment.DATABASE_URL;
  if (!raw) throw new Error('Missing sample database configuration.');
  const url = new URL(raw);
  if (url.protocol !== 'mysql:' || !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)) throw new Error('Operational samples require a local MySQL database.');
  if (mode === 'development' && decodeURIComponent(url.pathname.slice(1)) !== 'crispy_bite_dev') throw new Error('Operational samples require crispy_bite_dev or an isolated test database.');
  return { url: raw, database: decodeURIComponent(url.pathname.slice(1)), count };
}
