import { describe, expect, it } from 'vitest';
import { createSounder } from './sounder';
import { FakeAudioContext } from './fake-audio';

describe('sounder', () => {
  it('plays one generated click per down and per up', () => {
    const ctx = new FakeAudioContext();
    const s = createSounder(() => ctx);
    s.click('down');
    s.click('up');
    expect(ctx.oscillators).toHaveLength(2);
    expect(ctx.oscillators[0]?.frequency).toBeGreaterThan(ctx.oscillators[1]?.frequency ?? Infinity);
    expect(ctx.oscillators.every((o) => o.started !== undefined && o.stopped !== undefined)).toBe(true);
  });

  it('resumes a suspended context without throwing', () => {
    const ctx = new FakeAudioContext();
    ctx.state = 'suspended';
    createSounder(() => ctx).click('down');
    expect(ctx.resumeCalls).toBe(1);
  });

  it('does not throw when Web Audio is unavailable', () => {
    const s = createSounder(() => {
      throw new Error('no audio');
    });
    expect(() => {
      s.click('down');
      s.click('up');
    }).not.toThrow();
  });
});
