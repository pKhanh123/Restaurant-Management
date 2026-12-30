import { describe, expect, it } from 'vitest';
import { operationalSampleTarget, sampleCode } from './operational-sample-config';

describe('append-only operational samples target', () => {
  const dev = { NODE_ENV: 'development', DATABASE_URL: 'mysql://fixture@127.0.0.1:3306/crispy_bite_dev' };
  it('accepts the dedicated local development target and marks synthetic keys', () => {
    expect(operationalSampleTarget(dev, 100).database).toBe('crispy_bite_dev');
    expect(sampleCode('HD', 1)).toBe('SYN-OPS-HD-001');
  });
  it('rejects production mode, remote hosts, other databases and unsafe counts', () => {
    expect(() => operationalSampleTarget({ ...dev, NODE_ENV: 'production' }, 100)).toThrow();
    expect(() => operationalSampleTarget({ ...dev, DATABASE_URL: 'mysql://fixture@db.example.invalid/crispy_bite_dev' }, 100)).toThrow();
    expect(() => operationalSampleTarget({ ...dev, DATABASE_URL: 'mysql://fixture@localhost/live' }, 100)).toThrow();
    for (const count of [0, -1, 1.5, 201, NaN]) expect(() => operationalSampleTarget(dev, count)).toThrow();
  });
  it('uses the test guard instead of falling back to a development database', () => {
    expect(() => operationalSampleTarget({ ...dev, NODE_ENV: 'test' }, 100)).toThrow();
    expect(operationalSampleTarget({ ...dev, NODE_ENV: 'test', TEST_DATABASE_URL: 'mysql://fixture@127.0.0.1:3321/samples_test' }, 3).database).toBe('samples_test');
  });
});
