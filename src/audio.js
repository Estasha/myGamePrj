// 효과음은 모두 Web Audio로 실시간 합성합니다 (외부 사운드 파일 없음).
// 소리는 종류별 버스(weapon / world / ui)를 거쳐 master로 모이며, 각 버스 볼륨을 옵션에서 조절합니다.

const STORAGE_KEY = 'coreBreakerVolume';
export const VOLUME_DEFAULTS = { master: 80, weapon: 100, world: 100, ui: 100 };
const MASTER_BASE = 0.7; // 볼륨 100%일 때 실제 출력 배율

let volumes = loadVolumes();
let ctx = null;
let master = null;
let buses = {};
let noiseBuf = null;

function loadVolumes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return { ...VOLUME_DEFAULTS, ...saved };
  } catch {
    return { ...VOLUME_DEFAULTS };
  }
}

// 사람 귀는 로그 스케일로 듣기 때문에 0~100 값을 제곱해서 적용
const toGain = (v) => (v / 100) ** 2;

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(toGain(volumes.master) * MASTER_BASE, t, 0.02);
  for (const k of ['weapon', 'world', 'ui']) buses[k].gain.setTargetAtTime(toGain(volumes[k]), t, 0.02);
}

export function getVolumes() { return { ...volumes }; }

export function setVolume(key, value) {
  volumes[key] = Math.max(0, Math.min(100, Math.round(value)));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  applyVolumes();
}

export function resetVolumes() {
  volumes = { ...VOLUME_DEFAULTS };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  applyVolumes();
}

export function initAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.connect(ctx.destination);
    for (const k of ['weapon', 'world', 'ui']) {
      buses[k] = ctx.createGain();
      buses[k].connect(master);
    }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    applyVolumes();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function noise({ dur, freq, type = 'lowpass', gain = 0.5, q = 1, delay = 0, bus = 'world' }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(buses[bus]);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur);
}

function tone({ freq, endFreq = freq, dur, type = 'sine', gain = 0.3, delay = 0, bus = 'world' }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(buses[bus]);
  osc.start(t);
  osc.stop(t + dur);
}

const W = 'weapon', U = 'ui';

export const sfx = {
  // ---------- 무기 ----------
  shoot(kind = 'rifle') {
    if (kind === 'shotgun') {
      noise({ dur: 0.28, freq: 1600, gain: 0.8, bus: W });
      tone({ freq: 120, endFreq: 35, dur: 0.25, type: 'square', gain: 0.35, bus: W });
    } else if (kind === 'sniper') {
      noise({ dur: 0.4, freq: 2600, gain: 0.85, bus: W });
      tone({ freq: 200, endFreq: 30, dur: 0.45, type: 'sawtooth', gain: 0.3, bus: W });
      noise({ dur: 0.35, freq: 700, gain: 0.2, delay: 0.15, bus: W }); // 메아리
    } else if (kind === 'pistol') {
      noise({ dur: 0.08, freq: 4200, gain: 0.45, bus: W });
      tone({ freq: 320, endFreq: 80, dur: 0.08, type: 'square', gain: 0.18, bus: W });
    } else {
      noise({ dur: 0.11, freq: 3000, gain: 0.5, bus: W });
      tone({ freq: 180, endFreq: 45, dur: 0.12, type: 'square', gain: 0.22, bus: W });
    }
  },
  swing() {
    noise({ dur: 0.2, freq: 1400, type: 'bandpass', q: 1.5, gain: 0.55, bus: W });
    tone({ freq: 260, endFreq: 520, dur: 0.15, type: 'sawtooth', gain: 0.06, bus: W });
  },
  dash() {
    noise({ dur: 0.3, freq: 700, type: 'bandpass', q: 0.8, gain: 0.5, bus: W });
    tone({ freq: 200, endFreq: 600, dur: 0.2, type: 'triangle', gain: 0.15, bus: W });
  },
  empty() {
    tone({ freq: 1100, endFreq: 900, dur: 0.04, type: 'square', gain: 0.08, bus: W });
  },
  reload() {
    tone({ freq: 700, endFreq: 500, dur: 0.06, type: 'square', gain: 0.1, bus: W });
    noise({ dur: 0.08, freq: 2000, type: 'bandpass', gain: 0.3, delay: 0.55, bus: W });
    tone({ freq: 500, endFreq: 900, dur: 0.07, type: 'square', gain: 0.1, delay: 1.25, bus: W });
  },
  hit(weak = false) {
    tone({ freq: weak ? 1800 : 1300, endFreq: weak ? 1600 : 1150, dur: 0.05, type: 'square', gain: 0.1, bus: W });
  },

  // ---------- 적 / 환경 ----------
  enemyShot(vol = 1) {
    tone({ freq: 1000, endFreq: 220, dur: 0.22, type: 'sawtooth', gain: 0.1 * vol });
  },
  explode() {
    noise({ dur: 0.7, freq: 700, gain: 0.7 });
    tone({ freq: 140, endFreq: 30, dur: 0.5, gain: 0.5 });
  },
  hurt() {
    tone({ freq: 240, endFreq: 80, dur: 0.22, type: 'sawtooth', gain: 0.22 });
  },
  jumpLand() {
    noise({ dur: 0.08, freq: 400, gain: 0.25 });
  },

  // ---------- 알림 / UI ----------
  pickup() {
    tone({ freq: 500, endFreq: 1300, dur: 0.22, type: 'triangle', gain: 0.22, bus: U });
  },
  xp() {
    const f = 900 + Math.random() * 300;
    tone({ freq: f, endFreq: f * 1.5, dur: 0.07, type: 'triangle', gain: 0.07, bus: U });
  },
  wave() {
    tone({ freq: 330, dur: 0.18, type: 'triangle', gain: 0.25, bus: U });
    tone({ freq: 440, dur: 0.18, type: 'triangle', gain: 0.25, delay: 0.18, bus: U });
    tone({ freq: 660, dur: 0.35, type: 'triangle', gain: 0.25, delay: 0.36, bus: U });
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.22, type: 'triangle', gain: 0.22, delay: i * 0.08, bus: U }));
  },
  cardPick() {
    tone({ freq: 600, endFreq: 1300, dur: 0.18, type: 'square', gain: 0.1, bus: U });
  },
  reroll() {
    tone({ freq: 400, endFreq: 800, dur: 0.08, type: 'triangle', gain: 0.15, bus: U });
    tone({ freq: 500, endFreq: 1000, dur: 0.08, type: 'triangle', gain: 0.15, delay: 0.08, bus: U });
  },
};
