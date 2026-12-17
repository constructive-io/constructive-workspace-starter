import { describe, expect, it } from 'vitest';
import { API_VERSION, createRegistry, defineExtension } from '../index.ts';

const Visual = () => null;
const contribution = { title: 'Models', Visual };

describe('onboarding and settings contributions', () => {
  it('namespaces plugin contributions and preserves their definitions', () => {
    const registry = createRegistry(
      ['first', 'second'].map((id) =>
        defineExtension({
          id,
          apiVersion: API_VERSION,
          onboardingSteps: { connect: { ...contribution, optional: true } },
          settingsSections: { models: contribution },
        })
      )
    );
    expect([...registry.onboardingSteps.keys()]).toEqual([
      'first.connect',
      'second.connect',
    ]);
    expect(registry.settingsSections.get('second.models')).toBe(contribution);
    expect(registry.onboardingSteps.get('first.connect')?.optional).toBe(true);
  });

  it('refuses an invalid contribution atomically', () => {
    const registry = createRegistry([
      defineExtension({
        id: 'invalid',
        apiVersion: API_VERSION,
        settingsSections: { 'not a name': contribution },
        onboardingSteps: { connect: contribution },
      }),
    ]);
    expect(registry.refused).toHaveLength(1);
    expect(registry.onboardingSteps.size).toBe(0);
    expect(registry.settingsSections.size).toBe(0);
  });
});
