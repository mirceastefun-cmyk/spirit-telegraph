import { describe, expect, it } from 'vitest';
import { createAlarm } from './alarm';
import { FakeAudioContext } from './fake-audio';
import { createSounder } from './sounder';
import { createSoundActivity } from './sound-activity';
import { createSpeechAdapter, type UtteranceLike } from './speech';

describe('sound activity', () => {
  it('guards while playing and for 300 ms after end', () => {
    const a = createSoundActivity();
    a.markStart();
    expect(a.isPlaying()).toBe(true);
    expect(a.isGuarded(10_000)).toBe(true);
    a.markEnd(1000);
    expect(a.isPlaying()).toBe(false);
    expect(a.isGuarded(1299)).toBe(true);
    expect(a.isGuarded(1300)).toBe(false);
  });

  it('keeps playing until every start is ended', () => {
    const a = createSoundActivity();
    a.markStart();
    a.markStart();
    a.markEnd(5);
    expect(a.isPlaying()).toBe(true);
    a.markEnd(6);
    expect(a.isPlaying()).toBe(false);
    a.markEnd(7);
    expect(a.isPlaying()).toBe(false);
  });

  it('marks speech start and end through utterance callbacks', () => {
    const a = createSoundActivity();
    let clock = 0;
    const utterances: UtteranceLike[] = [];
    const adapter = createSpeechAdapter({
      synth: { speak: () => {}, cancel: () => {}, getVoices: () => [] },
      createUtterance: (text) => {
        const u = { text, lang: '', rate: 1, pitch: 1, voice: null };
        utterances.push(u);
        return u;
      },
      activity: a,
      now: () => clock,
    });
    adapter.speak('hi', { lang: 'en' });
    expect(a.isPlaying()).toBe(true);
    clock = 800;
    utterances[0]?.onend?.();
    expect(a.isPlaying()).toBe(false);
    expect(a.lastEndMs()).toBe(800);
  });

  it('marks sounder clicks and alarm rings', async () => {
    const a = createSoundActivity();
    const ctx = new FakeAudioContext();
    createSounder(
      () => ctx,
      a,
      () => 100,
    ).click('down');
    expect(a.isGuarded(120)).toBe(true);
    expect(a.isGuarded(500)).toBe(false);

    const b = createSoundActivity();
    const alarm = createAlarm(
      () => ctx,
      { setInterval: () => 1, clearInterval: () => {} },
      b,
      () => 0,
    );
    alarm.start(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(b.isGuarded(1000)).toBe(true);
    alarm.stop();
  });
});
