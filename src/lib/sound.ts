/** Small WebAudio sound effects; no asset files. Silent until the browser allows audio (after a user gesture). */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, gain = 0.15, type: OscillatorType = 'sine'): void {
  const c = audio();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  osc.connect(g).connect(c.destination);
  osc.start(c.currentTime + start);
  osc.stop(c.currentTime + start + dur + 0.02);
}

export function playComplete(): void {
  tone(880, 0, 0.12);
  tone(1318, 0.07, 0.18);
}

export function playGoal(): void {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25, 0.14, 'triangle'));
}

export function playReminder(): void {
  tone(988, 0, 0.15);
  tone(784, 0.18, 0.25);
}

let alarmTimer: ReturnType<typeof setInterval> | undefined;

export function startAlarm(): void {
  stopAlarm();
  const ring = () => {
    tone(1175, 0, 0.18, 0.2, 'square');
    tone(1175, 0.25, 0.18, 0.2, 'square');
  };
  ring();
  alarmTimer = setInterval(ring, 1200);
}

export function stopAlarm(): void {
  clearInterval(alarmTimer);
  alarmTimer = undefined;
}
