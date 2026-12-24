const assert = require('node:assert/strict');
const { test } = require('node:test');
const { resolvePlaywrightTarget } = require('./playwright-target.cjs');

const local = {
  PLAYWRIGHT_BASE_URL: 'http://127.0.0.1:51964',
  DATABASE_URL: 'mysql://fixture:fixture-only@127.0.0.1:51963/crispy_bite_dot_e2e_test'
};

test('local Playwright never defaults to or reuses a preview', () => {
  assert.throws(() => resolvePlaywrightTarget({}), /PLAYWRIGHT_BASE_URL/);
  assert.throws(() => resolvePlaywrightTarget({ CI: 'true' }), /PLAYWRIGHT_BASE_URL/);
  for (const endpoint of ['http://localhost:4000', 'http://127.0.0.1:4000', 'http://[::1]:4000']) {
    assert.throws(() => resolvePlaywrightTarget({ ...local, PLAYWRIGHT_BASE_URL: endpoint }), /preview port/);
  }
  assert.equal(resolvePlaywrightTarget(local).webServer.reuseExistingServer, false);
});

test('the isolated local server starts with the explicit API port and matching database', () => {
  const actual = resolvePlaywrightTarget(local);
  assert.equal(actual.baseURL, local.PLAYWRIGHT_BASE_URL);
  assert.equal(actual.webServer.url, local.PLAYWRIGHT_BASE_URL + '/health');
  assert.deepEqual(actual.storageState, {
    cookies: [], origins: [{
      origin: local.PLAYWRIGHT_BASE_URL,
      localStorage: [{ name: '@crispy_bite_custom_server_host', value: local.PLAYWRIGHT_BASE_URL }]
    }]
  });
  assert.deepEqual(actual.webServer.env, {
    PORT: '51964', NODE_ENV: 'production', DATABASE_URL: local.DATABASE_URL, TEST_DATABASE_URL: local.DATABASE_URL
  });
});

test('rejects remote or operational database targets and does not echo supplied credentials', () => {
  for (const database of [
    'mysql://fixture:reject-this-value@127.0.0.1:3307/crispy_bite_test',
    'mysql://fixture:reject-this-value@127.0.0.1:51963/crispy_bite_dev',
    'mysql://fixture:reject-this-value@remote.invalid:51963/crispy_bite_test',
    'mysql://fixture:reject-this-value@127.0.0.1:51963/crispy_bite_test?socket=/tmp/mysql.sock'
  ]) {
    assert.throws(() => resolvePlaywrightTarget({ ...local, DATABASE_URL: database }), error =>
      /separate loopback MySQL/.test(error.message) && !error.message.includes('reject-this-value')
    );
  }
  assert.throws(() => resolvePlaywrightTarget({
    ...local, TEST_DATABASE_URL: 'mysql://fixture:fixture-only@127.0.0.1:51962/crispy_bite_test'
  }), /must match/);
});

test('the GitHub Actions isolated service keeps its current localhost defaults', () => {
  const ciDb = 'mysql://fixture:fixture-only@127.0.0.1:3306/crispy_bite_test';
  const actual = resolvePlaywrightTarget({ CI: 'true', GITHUB_ACTIONS: 'true', DATABASE_URL: ciDb, TEST_DATABASE_URL: ciDb });
  assert.equal(actual.baseURL, 'http://localhost:4000');
  assert.equal(actual.storageState, undefined);
  assert.equal(actual.webServer.reuseExistingServer, false);
  assert.equal(actual.webServer.env.DATABASE_URL, ciDb);
});

const { resolvePlaywrightCoverage, resolveExtendedPlaywrightTarget } = require('./playwright-target.cjs');

test('the standard and extended profiles are explicit without removing legacy opt-ins', () => {
  assert.equal(resolvePlaywrightCoverage({}), 'standard');
  assert.equal(resolvePlaywrightCoverage({ PLAYWRIGHT_UI_A_TEST: '1' }), 'legacy');
  assert.equal(resolvePlaywrightCoverage({ PLAYWRIGHT_COVERAGE: 'extended' }), 'extended');
  assert.throws(() => resolvePlaywrightCoverage({ PLAYWRIGHT_COVERAGE: 'unknown' }), /unknown PLAYWRIGHT_COVERAGE/);
});

test('extended mode requires its exact independent browser and synthetic schemas', () => {
  const env = {
    ...local,
    PLAYWRIGHT_COVERAGE: 'extended',
    DATABASE_URL: 'mysql://fixture:fixture-only@127.0.0.1:51963/crispy_bite_browser_extended_test',
    FORECAST_DEMO_DATABASE_URL: 'mysql://fixture:fixture-only@127.0.0.1:51963/crispy_bite_forecast_demo'
  };
  const { db, forecast, webServer } = resolveExtendedPlaywrightTarget(env);
  assert.notEqual(db.pathname, forecast.pathname);
  assert.equal(webServer.env.FORECAST_DEMO_DATABASE_URL, env.FORECAST_DEMO_DATABASE_URL);
  for (const rejected of [
    { ...env, DATABASE_URL: local.DATABASE_URL },
    { ...env, FORECAST_DEMO_DATABASE_URL: '' },
    { ...env, FORECAST_DEMO_DATABASE_URL: env.DATABASE_URL },
    { ...env, FORECAST_DEMO_DATABASE_URL: env.FORECAST_DEMO_DATABASE_URL.replace('51963', '3307') },
    { ...env, FORECAST_DEMO_DATABASE_URL: env.FORECAST_DEMO_DATABASE_URL + '?socket=/tmp/qa.sock' }
  ]) {
    assert.throws(() => resolveExtendedPlaywrightTarget(rejected), /FORECAST_DEMO_DATABASE_URL|extended coverage requires/);
  }
});
