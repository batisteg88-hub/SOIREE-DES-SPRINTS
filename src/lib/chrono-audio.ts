'use client';

/**
 * Starter audio — Olympic / international meet style.
 * - Take your marks: real competition PA command (Roma 2009, CC0)
 * - Start: Swiss Timing StartTime V BIP (Omega Olympic dual-tone)
 * See public/sounds/chrono/ATTRIBUTION.txt
 */

let sharedCtx: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer | null>();

const TAKE_YOUR_MARKS_URL = '/sounds/chrono/take-your-marks.mp3';
const START_BIP_URL = '/sounds/chrono/start-bip.mp3';

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AC) return null;
  if (!sharedCtx) sharedCtx = new AC();
  return sharedCtx;
}

/** Unlock audio on a user gesture (iOS). */
export async function unlockChronoAudio(): Promise<void> {
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      /* ignore */
    }
  }
  // Warm decode so marks/start feel instant after the first tap.
  void loadBuffer(TAKE_YOUR_MARKS_URL);
  void loadBuffer(START_BIP_URL);
}

async function loadBuffer(url: string): Promise<AudioBuffer | null> {
  if (bufferCache.has(url)) return bufferCache.get(url) ?? null;
  const ctx = getCtx();
  if (!ctx) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const arr = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(arr.slice(0));
    bufferCache.set(url, buf);
    return buf;
  } catch {
    bufferCache.set(url, null);
    return null;
  }
}

async function playBuffer(url: string): Promise<boolean> {
  const ctx = getCtx();
  if (!ctx) return false;
  const buf = await loadBuffer(url);
  if (!buf) return false;
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = buf;
  gain.gain.value = 1;
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start();
  await sleep(Math.max(50, buf.duration * 1000));
  return true;
}

/** Competition “Take your marks” (PA sample), with speech/beep fallback. */
export async function playTakeYourMarks(): Promise<void> {
  await unlockChronoAudio();
  if (await playBuffer(TAKE_YOUR_MARKS_URL)) return;

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance('Take your marks');
      u.lang = 'en-US';
      u.rate = 0.95;
      u.pitch = 1;
      await new Promise<void>((resolve) => {
        u.onend = () => resolve();
        u.onerror = () => resolve();
        window.speechSynthesis.speak(u);
        setTimeout(resolve, 2500);
      });
      return;
    } catch {
      /* fall through */
    }
  }
  await playTone(660, 0.18, 0.08);
  await sleep(120);
  await playTone(660, 0.18, 0.08);
}

/** Swiss Timing / Omega swimming BIP (dual-tone ~0.15 s). */
export async function playStartBeep(): Promise<void> {
  await unlockChronoAudio();
  if (await playBuffer(START_BIP_URL)) return;
  await playSwissTimingBip();
}

/** Fallback: measured StartTime V swimming BIP (892.5 + 1020 Hz). */
async function playSwissTimingBip(): Promise<void> {
  const ctx = getCtx();
  if (!ctx) return;
  const durationSec = 0.15;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);

  for (const freq of [892.5, 1020]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.5, now + 0.004);
    gain.gain.setValueAtTime(0.5, now + durationSec - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }
  await sleep(durationSec * 1000 + 40);
}

async function playTone(
  freq: number,
  durationSec: number,
  gainValue: number
): Promise<void> {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.value = gainValue;
  osc.connect(gain);
  gain.connect(ctx.destination);
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(gainValue, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
  await sleep(durationSec * 1000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
