/**
 * Lightweight Web Audio API sound effects for the Big Stage (?view=stage).
 * Generates crisp gavel / fanfare tones with zero external audio files.
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockStageAudio(): boolean {
  const ctx = getAudioContext();
  return Boolean(ctx);
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak: number = 0.16
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Celebratory 4-note fanfare + gavel strike when a player goes SOLD. */
export function playSoldChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    // Gavel thud
    playTone(ctx, 130, 0, 0.16, 'sine', 0.25);
    // Victory arpeggio (C5 - E5 - G5 - C6)
    playTone(ctx, 523.25, 0.05, 0.22, 'triangle', 0.16);
    playTone(ctx, 659.25, 0.16, 0.22, 'triangle', 0.16);
    playTone(ctx, 783.99, 0.27, 0.25, 'triangle', 0.18);
    playTone(ctx, 1046.5, 0.39, 0.55, 'triangle', 0.2);
  } catch {
    // Ignore audio errors when browser blocks autoplay
  }
}

/** Clean 2-tone descending pass chime when a player goes UNSOLD. */
export function playUnsoldChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 392.0, 0, 0.2, 'sine', 0.13);
    playTone(ctx, 293.66, 0.16, 0.32, 'sine', 0.13);
  } catch {
    // Ignore
  }
}

/** Subtle crisp tap when a live bid increases or player changes. */
export function playBidTick(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 880, 0, 0.08, 'sine', 0.08);
  } catch {
    // Ignore
  }
}
