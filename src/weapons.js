import * as THREE from 'three';

// ---------- 무기 모델 ----------
const mats = {
  dark: new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.45, metalness: 0.7 }),
  mid: new THREE.MeshStandardMaterial({ color: 0x3d4450, roughness: 0.5, metalness: 0.6 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x5a3b26, roughness: 0.8, metalness: 0.1 }),
  tube: new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }),
};
const glow = (color) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6 });

function model(build) {
  return () => {
    const group = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = group) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };
    const muzzlePos = build(add, group);
    let muzzle = null;
    if (muzzlePos) {
      muzzle = new THREE.Object3D();
      muzzle.position.set(...muzzlePos);
      group.add(muzzle);
    }
    group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    return { group, muzzle };
  };
}

const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Cyl = (r1, r2, h, seg = 12, open = false) => new THREE.CylinderGeometry(r1, r2, h, seg, 1, open);
const PI2 = Math.PI / 2;

const buildRifle = model((add) => {
  const { dark, mid, tube } = mats;
  add(Box(0.09, 0.11, 0.48), mid, 0, 0, 0);
  add(Box(0.07, 0.05, 0.3), dark, 0, 0.07, -0.02);
  add(Box(0.05, 0.03, 0.08), dark, 0, 0.105, 0.02);
  add(Cyl(0.03, 0.03, 0.12, 20, true), tube, 0, 0.15, 0.02, PI2);
  add(Cyl(0.018, 0.022, 0.32, 10), dark, 0, 0.01, -0.38, PI2);
  add(Box(0.07, 0.07, 0.2), dark, 0, -0.01, -0.3);
  add(Box(0.06, 0.16, 0.08), dark, 0, -0.12, -0.06, 0.25);
  add(Box(0.06, 0.13, 0.06), dark, 0, -0.1, 0.12, -0.3);
  add(Box(0.07, 0.09, 0.2), mid, 0, -0.02, 0.32);
  add(Box(0.092, 0.012, 0.3), glow(0x3ab8ff), 0, 0.02, -0.05);
  return [0, 0.01, -0.56];
});

const buildShotgun = model((add) => {
  const { dark, mid, wood } = mats;
  add(Box(0.1, 0.12, 0.3), mid, 0, 0, 0.02);
  add(Cyl(0.028, 0.028, 0.55, 12), dark, 0, 0.025, -0.38, PI2);
  add(Cyl(0.022, 0.022, 0.42, 10), dark, 0, -0.035, -0.32, PI2);
  add(Box(0.085, 0.07, 0.16), wood, 0, -0.035, -0.3);
  add(Box(0.08, 0.11, 0.26), wood, 0, -0.04, 0.3, -0.1);
  add(Box(0.055, 0.12, 0.06), dark, 0, -0.1, 0.13, -0.35);
  add(Box(0.03, 0.02, 0.03), dark, 0, 0.07, 0.0);
  add(new THREE.SphereGeometry(0.008, 8, 6), glow(0xff9a2e), 0, 0.06, -0.64);
  add(Box(0.102, 0.012, 0.2), glow(0xff9a2e), 0, 0.03, 0.02);
  return [0, 0.025, -0.67];
});

const buildSniper = model((add) => {
  const { dark, mid, tube } = mats;
  add(Box(0.09, 0.11, 0.5), mid, 0, 0, 0);
  add(Cyl(0.02, 0.024, 0.6, 12), dark, 0, 0.01, -0.53, PI2);
  add(Box(0.05, 0.05, 0.08), dark, 0, 0.01, -0.86);
  add(Box(0.04, 0.05, 0.04), dark, 0, 0.085, -0.08);
  add(Box(0.04, 0.05, 0.04), dark, 0, 0.085, 0.1);
  add(Cyl(0.04, 0.04, 0.32, 20, true), tube, 0, 0.13, 0.01, PI2);
  add(Cyl(0.052, 0.044, 0.07, 20, true), tube, 0, 0.13, -0.18, PI2);
  add(Box(0.06, 0.1, 0.07), dark, 0, -0.1, -0.02);
  add(Box(0.06, 0.13, 0.06), dark, 0, -0.1, 0.15, -0.3);
  add(Box(0.07, 0.12, 0.28), mid, 0, -0.03, 0.38);
  add(Box(0.092, 0.012, 0.36), glow(0x7dff6a), 0, 0.02, -0.02);
  return [0, 0.01, -0.9];
});

const buildPistol = model((add) => {
  const { dark, mid } = mats;
  add(Box(0.05, 0.055, 0.22), dark, 0, 0.03, -0.02);
  add(Box(0.045, 0.035, 0.18), mid, 0, -0.01, -0.03);
  add(Box(0.045, 0.13, 0.07), mid, 0, -0.08, 0.06, -0.25);
  add(Box(0.008, 0.012, 0.01), dark, -0.014, 0.064, 0.08);
  add(Box(0.008, 0.012, 0.01), dark, 0.014, 0.064, 0.08);
  add(Box(0.006, 0.012, 0.01), glow(0xffd23f), 0, 0.064, -0.12);
  add(Box(0.052, 0.008, 0.14), glow(0xff5ac8), 0, 0.012, -0.03);
  return [0, 0.03, -0.14];
});

const buildBlade = model((add, group) => {
  const { dark, mid } = mats;
  const pivot = new THREE.Group();
  pivot.rotation.set(-0.9, 0, 0.25);
  group.add(pivot);
  add(Cyl(0.022, 0.026, 0.22, 10), dark, 0, 0, 0, 0, 0, 0, pivot);
  add(Box(0.15, 0.035, 0.06), mid, 0, 0.12, 0, 0, 0, 0, pivot);
  add(Box(0.03, 0.86, 0.065), glow(0x4ff0ff), 0, 0.57, 0, 0, 0, 0, pivot);
  add(Box(0.012, 0.88, 0.085), new THREE.MeshBasicMaterial({ color: 0xc8fbff }), 0, 0.57, 0, 0, 0, 0, pivot);
  return null;
});

// ---------- 무기 정의 ----------
// spread 단위: 라디안 근사. ui 값(1~5)은 메뉴의 능력치 막대 표시용
export const WEAPONS = {
  rifle: {
    name: '돌격소총', desc: '균형 잡힌 자동 소총', build: buildRifle,
    damage: 20, pellets: 1, interval: 0.095, mag: 30, reload: 1.5,
    hipSpread: 0.006, bloom: 0.004, maxBloom: 0.03, bloomDecay: 0.05, adsSpread: 0.3, adsFov: 50,
    recoil: 0.012, range: 200, pierce: 0,
    rest: [0.24, -0.24, -0.5], sightHeight: 0.15, aimZ: -0.32, sound: 'rifle', flash: 0.22,
    ui: { 피해: 2, 연사: 5, 정확도: 3, 탄창: 4 },
  },
  shotgun: {
    name: '샷건', desc: '근거리 산탄 9발. 멀수록 약해짐', build: buildShotgun,
    damage: 13, pellets: 9, interval: 0.75, mag: 6, reload: 2.0,
    hipSpread: 0.075, bloom: 0, maxBloom: 0, bloomDecay: 0, adsSpread: 0.7, adsFov: 62,
    recoil: 0.06, range: 60, pierce: 0, falloff: [8, 24, 0.25],
    rest: [0.24, -0.25, -0.5], sightHeight: 0.062, aimZ: -0.36, sound: 'shotgun', flash: 0.4,
    ui: { 피해: 5, 연사: 1, 정확도: 1, 탄창: 1 },
  },
  sniper: {
    name: '저격총', desc: '강력한 한 발. 적 3명까지 관통', build: buildSniper,
    damage: 120, pellets: 1, interval: 1.1, mag: 5, reload: 2.4,
    hipSpread: 0.05, bloom: 0, maxBloom: 0, bloomDecay: 0, adsSpread: 0.0, adsFov: 22,
    recoil: 0.08, range: 300, pierce: 3, scope: true,
    rest: [0.25, -0.25, -0.5], sightHeight: 0.13, aimZ: -0.25, sound: 'sniper', flash: 0.35,
    ui: { 피해: 5, 연사: 1, 정확도: 5, 탄창: 1 },
  },
  pistol: {
    name: '권총', desc: '정확한 반자동. 클릭할 때마다 발사', build: buildPistol, semi: true,
    damage: 32, pellets: 1, interval: 0.13, mag: 12, reload: 1.1,
    hipSpread: 0.004, bloom: 0.008, maxBloom: 0.025, bloomDecay: 0.1, adsSpread: 0.4, adsFov: 58,
    recoil: 0.025, range: 150, pierce: 0, moveMult: 1.05,
    rest: [0.2, -0.2, -0.42], sightHeight: 0.064, aimZ: -0.33, sound: 'pistol', flash: 0.16,
    ui: { 피해: 3, 연사: 3, 정확도: 4, 탄창: 2 },
  },
  blade: {
    name: '에너지 블레이드', desc: '탄약 없는 근접 베기. 우클릭으로 돌진', build: buildBlade, melee: true,
    damage: 75, interval: 0.45, range: 3.6, arc: 0.55, moveMult: 1.15,
    dash: { speed: 22, time: 0.2, cooldown: 1.6 },
    rest: [0.3, -0.35, -0.5], sightHeight: 0, aimZ: -0.5, sound: 'swing',
    ui: { 피해: 4, 연사: 3, 정확도: 5, 탄창: 5 },
  },
};

export const WEAPON_ORDER = ['rifle', 'shotgun', 'sniper', 'pistol', 'blade'];
