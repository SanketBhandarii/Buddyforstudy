import { describe, it, expect } from 'vitest';
import { cleanProfile, planSync, subjectsFor, listClasses, type Profile } from './rules';

const device: Profile = { role: 'student', classLevel: 10, onboardedAt: '2026-11-19T09:00:00.000Z', updatedAt: '2026-11-19T09:00:00.000Z' };
const account: Profile = { role: 'teacher', classLevel: 6, classes: [6, 7], onboardedAt: '2026-11-01T09:00:00.000Z', updatedAt: '2026-11-01T09:00:00.000Z' };

describe('the device and the account', () => {
  it('a device profile goes to an account that has none (only if it still has none)', () => {
    expect(planSync(device, null, false)).toEqual({ use: device, push: 'if-empty' });
  });
  it('an account that has a profile wins, even over a newer device one', () => {
    expect(planSync(device, account, false)).toEqual({ use: account, push: 'none' });
  });
  it('a new device with nothing takes the account profile', () => {
    expect(planSync(null, account, false)).toEqual({ use: account, push: 'none' });
  });
  it('nothing anywhere: nothing to do (onboarding will ask)', () => {
    expect(planSync(null, null, false)).toEqual({ use: null, push: 'none' });
  });
  it('a change this reader saved here that never reached the server is sent again', () => {
    expect(planSync(device, account, true)).toEqual({ use: device, push: 'overwrite' });
  });
});

describe('a stored profile read back', () => {
  it('drops what does not fit', () => {
    expect(cleanProfile({ role: 'king', classLevel: 14, classes: [3, 3, 0, 2], subjects: ['maths', 4], updatedAt: 'x', a11y: {} })).toEqual({ classes: [2, 3], subjects: ['maths'], updatedAt: 'x' });
    expect(cleanProfile('nope')).toBeNull();
  });
});

describe('subjects and words', () => {
  it('offers the subjects of the class', () => {
    expect(subjectsFor(4).map((s) => s.key)).toContain('evs');
    expect(subjectsFor(10).map((s) => s.key)).toContain('social-science');
    expect(subjectsFor(12).map((s) => s.key)).toContain('physics');
    expect(subjectsFor(undefined)).toEqual([]);
  });
  it('lists classes the way people say them', () => {
    expect(listClasses([6, 7, 9])).toBe('6, 7 and 9');
    expect(listClasses([8])).toBe('8');
  });
});
