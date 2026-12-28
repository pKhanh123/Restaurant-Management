import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (relativePath: string) =>
  readFileSync(resolve(__dirname, relativePath), 'utf8');

const readWorkspaceFile = (relativePath: string) =>
  readFileSync(resolve(__dirname, '..', '..', relativePath), 'utf8');

const testSeedPassword = (source: string, role: 'ADMIN' | 'CASHIER' | 'KITCHEN') =>
  source.match(new RegExp(`process\\.env\\.SEED_${role}_PASSWORD\\s*\\|\\|\\s*\\(isTestEnv\\s*\\?\\s*'([^']+)'\\s*:\\s*''\\)`))?.[1];

describe('web warning guards', () => {
  it('does not pass pointerEvents as a View prop in ToastContext', () => {
    const source = readSource('contexts/ToastContext.tsx');

    expect(source).not.toContain('<View pointerEvents=');
  });

  it('uses web-compatible toast shadows instead of deprecated shadow style props', () => {
    const source = readSource('contexts/ToastContext.tsx');

    expect(source).not.toMatch(/\bshadow(?:Color|Offset|Opacity|Radius)\b/);
  });

  it('uses web-compatible elevation tokens instead of deprecated shadow style props', () => {
    const source = readSource('theme/spacing.ts');

    expect(source).not.toMatch(/\bshadow(?:Color|Offset|Opacity|Radius)\b/);
  });

  it('does not pass accessible=false through AppIcon to DOM-backed icons', () => {
    const source = readSource('ui/AppIcon.tsx');

    expect(source).not.toContain('accessible={Boolean(accessibilityLabel)}');
  });

  it('keeps frontend demo login aligned with test-only seed accounts', () => {
    const seedSource = readWorkspaceFile('backend/prisma/seed.ts');
    const authSource = readSource('contexts/AuthContext.tsx');

    for (const role of ['CASHIER', 'KITCHEN', 'ADMIN'] as const) {
      const password = testSeedPassword(seedSource, role);
      expect(password, `${role} must have a test-only seed password`).toBeDefined();
      expect(authSource).toContain(`${role}: { u: '${role.toLowerCase()}', p: '${password}' }`);
    }
  });
});
