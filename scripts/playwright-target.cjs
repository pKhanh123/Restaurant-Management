const assertLoopback = (hostname) =>
  hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';

function fail(message) {
  throw new Error(`Playwright target: ${message}`);
}

function parseURL(value, label) {
  try {
    return new URL(value);
  } catch {
    // Connection strings can contain credentials. Do not echo the input.
    return fail(`${label} must be an explicit, valid URL.`);
  }
}

function resolvePlaywrightTarget(env) {
  const githubCI = env.CI === 'true' && env.GITHUB_ACTIONS === 'true';
  const web = parseURL(
    env.PLAYWRIGHT_BASE_URL ?? (githubCI ? 'http://localhost:4000' : undefined),
    'PLAYWRIGHT_BASE_URL'
  );
  const webPort = Number(web.port);
  if (
    web.protocol !== 'http:' || !assertLoopback(web.hostname) || webPort < 1024 ||
    web.username || web.password || web.pathname !== '/' || web.search || web.hash ||
    [3306, 3307, 8081].includes(webPort) || (webPort === 4000 && !githubCI)
  ) {
    fail('the web server must use an isolated loopback HTTP port; local preview port 4000 is not allowed.');
  }

  const db = parseURL(env.DATABASE_URL, 'DATABASE_URL');
  const dbPort = Number(db.port);
  if (
    db.protocol !== 'mysql:' || !assertLoopback(db.hostname) || !db.username || dbPort < 1024 ||
    !/^\/crispy(?:_[a-z0-9]+)*_test$/.test(db.pathname) || db.search || db.hash ||
    dbPort === webPort || [3307, 4000, 8081].includes(dbPort) || (dbPort === 3306 && !githubCI)
  ) {
    fail('DATABASE_URL must use a separate loopback MySQL *_test database and port.');
  }
  // The production-mode E2E server uses DATABASE_URL. Keep anything inspecting
  // TEST_DATABASE_URL pointed at the same isolated target.
  if (env.TEST_DATABASE_URL && parseURL(env.TEST_DATABASE_URL, 'TEST_DATABASE_URL').href !== db.href) {
    fail('TEST_DATABASE_URL must match DATABASE_URL for browser tests.');
  }

  return {
    baseURL: web.origin,
    // On non-default ports the frontend's ordinary browser fallback still
    // derives :4000. Use its existing per-browser configuration for test
    // contexts only. GitHub CI's default origin already resolves correctly.
    storageState: webPort === 4000 ? undefined : {
      cookies: [],
      origins: [{
        origin: web.origin,
        localStorage: [{ name: '@crispy_bite_custom_server_host', value: web.origin }]
      }]
    },
    webServer: {
      command: 'node backend/dist/src/server.js',
      url: new URL('/health', web).href,
      reuseExistingServer: false,
      timeout: 25000,
      env: {
        PORT: String(webPort),
        NODE_ENV: 'production',
        DATABASE_URL: db.href,
        TEST_DATABASE_URL: db.href
      }
    }
  };
}

module.exports = { resolvePlaywrightTarget };
