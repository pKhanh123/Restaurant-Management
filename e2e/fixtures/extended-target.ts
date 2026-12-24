import { resolveExtendedPlaywrightTarget } from '../../scripts/playwright-target.cjs';

/** Returns undefined for legacy opt-in launchers, which retain their own exact guards. */
export function extendedTarget(baseURL?: string) {
  if (process.env.PLAYWRIGHT_COVERAGE !== 'extended') return undefined;
  const target = resolveExtendedPlaywrightTarget(process.env);
  if (!baseURL || new URL(baseURL).origin !== target.baseURL) {
    throw new Error('The browser fixture is not using the verified extended Playwright origin.');
  }
  return target;
}
