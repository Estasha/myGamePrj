import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/*
 * 직접 만든 3D 모델(.glb / .gltf) 불러오기
 * ------------------------------------------------------------------
 * assets/models/ 폴더에 아래 파일 이름으로 넣으면 자동으로 사용됩니다.
 * 파일이 없으면 기존의 기본 도형 모델을 그대로 씁니다.
 *
 * 각 항목 설정
 *   file        : assets/models/ 안의 파일 이름
 *   scale       : 크기 배율 (모델 단위 1 = 1미터 기준)
 *   rotation    : [x, y, z] 회전(도). 모델 방향이 맞지 않을 때 조정
 *   offset      : [x, y, z] 위치 보정(미터)
 *   sightHeight : (무기) 조준경 높이. 정조준 시 이 높이가 화면 중앙에 옴. null이면 기본값 사용
 *
 * 모델 제작 규칙
 *   무기: 총구가 -Z(앞)를 향하고 손잡이 근처가 원점. 총구 끝에 'muzzle' 이름의 빈 오브젝트를 두면
 *         총구 화염/예광탄 위치로 사용 (없으면 모델 맨 앞 중앙을 자동 사용)
 *   적  : 정면이 +Z를 향하고 몸통 중심이 원점. 이름에 'weak'가 들어간 부위는 약점(2배 피해)
 *         애니메이션이 들어 있으면 모두 반복 재생
 */
export const MODEL_DIR = 'assets/models/';

export const MODEL_CONFIG = {
  weapons: {
    rifle:   { file: 'rifle.glb',   scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0], sightHeight: null },
    shotgun: { file: 'shotgun.glb', scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0], sightHeight: null },
    sniper:  { file: 'sniper.glb',  scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0], sightHeight: null },
    pistol:  { file: 'pistol.glb',  scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0], sightHeight: null },
    blade:   { file: 'blade.glb',   scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
  },
  enemies: {
    drone:  { file: 'drone.glb',  scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
    rusher: { file: 'rusher.glb', scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
    heavy:  { file: 'heavy.glb',  scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
  },
};

const loaded = { weapons: {}, enemies: {} }; // id → gltf

/** 설정된 모델 파일을 모두 시도해서 불러옴. 없는 파일은 조용히 건너뜀 */
export async function loadModels() {
  const loader = new GLTFLoader();
  const jobs = [];
  for (const kind of ['weapons', 'enemies']) {
    for (const [id, cfg] of Object.entries(MODEL_CONFIG[kind])) {
      if (!cfg.file) continue;
      const url = MODEL_DIR + cfg.file;
      jobs.push((async () => {
        // HEAD 요청으로 파일이 있는지 먼저 확인 (없으면 로더 에러 없이 건너뜀)
        const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
        if (!head || !head.ok) return;
        try {
          loaded[kind][id] = await loader.loadAsync(url);
          console.info(`[models] 불러옴: ${url}`);
        } catch (err) {
          console.warn(`[models] 불러오기 실패: ${url}`, err);
        }
      })());
    }
  }
  await Promise.all(jobs);
  return {
    weapons: Object.keys(loaded.weapons),
    enemies: Object.keys(loaded.enemies),
  };
}

export function hasCustomModels() {
  return Object.keys(loaded.weapons).length + Object.keys(loaded.enemies).length > 0;
}

const DEG = Math.PI / 180;

/** 설정(scale/rotation/offset)을 적용한 래퍼 그룹으로 감싸기 */
function wrap(object, cfg) {
  const holder = new THREE.Group();
  object.scale.multiplyScalar(cfg.scale ?? 1);
  const [rx, ry, rz] = cfg.rotation ?? [0, 0, 0];
  object.rotation.set(object.rotation.x + rx * DEG, object.rotation.y + ry * DEG, object.rotation.z + rz * DEG);
  object.position.add(new THREE.Vector3(...(cfg.offset ?? [0, 0, 0])));
  holder.add(object);
  holder.updateMatrixWorld(true);
  return holder;
}

/**
 * 무기 모델 생성. 파일이 없으면 null
 * @returns {{ group: THREE.Group, muzzle: THREE.Object3D|null, sightHeight: number|null } | null}
 */
export function createWeaponModel(id, isMelee) {
  const gltf = loaded.weapons[id];
  if (!gltf) return null;
  const cfg = MODEL_CONFIG.weapons[id];
  const group = wrap(SkeletonUtils.clone(gltf.scene), cfg);
  group.traverse((o) => {
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; }
  });

  let muzzle = null;
  if (!isMelee) {
    // 'muzzle' 오브젝트의 위치를 그룹 기준 좌표로 옮겨 둠 (중첩/회전되어 있어도 정확하게)
    const pos = new THREE.Vector3();
    const marker = group.getObjectByName('muzzle');
    if (marker) marker.getWorldPosition(pos);
    else {
      const box = new THREE.Box3().setFromObject(group);
      pos.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z);
    }
    muzzle = new THREE.Object3D();
    muzzle.position.copy(pos);
    group.add(muzzle);
  }
  return { group, muzzle, sightHeight: cfg.sightHeight ?? null };
}

/**
 * 적 모델 생성. 파일이 없으면 null
 * @returns {{ root: THREE.Object3D, materials: THREE.Material[], mixer: THREE.AnimationMixer|null } | null}
 */
export function createEnemyModel(type) {
  const gltf = loaded.enemies[type];
  if (!gltf) return null;
  const cfg = MODEL_CONFIG.enemies[type];
  const clone = SkeletonUtils.clone(gltf.scene);
  const root = wrap(clone, cfg);

  // 피격 시 번쩍이는 효과를 위해 재질을 개체마다 복제하고 원래 발광값을 기억
  const materials = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const cloneMat = (m) => {
      const c = m.clone();
      if (c.emissive) c.userData.orig = { emissive: c.emissive.clone(), intensity: c.emissiveIntensity };
      materials.push(c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
  });

  // 이름에 'weak'가 들어간 오브젝트와 그 하위 메시는 약점
  root.traverse((o) => {
    if (o.name && o.name.toLowerCase().includes('weak')) {
      o.traverse((c) => { if (c.isMesh) c.userData.weak = true; });
    }
  });

  let mixer = null;
  if (gltf.animations.length) {
    mixer = new THREE.AnimationMixer(clone);
    for (const clip of gltf.animations) mixer.clipAction(clip).play();
  }
  return { root, materials, mixer };
}

/** 커스텀 모델 피격 번쩍임 */
export function setFlash(materials, on) {
  for (const m of materials) {
    if (!m.emissive || !m.userData.orig) continue;
    if (on) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9; }
    else { m.emissive.copy(m.userData.orig.emissive); m.emissiveIntensity = m.userData.orig.intensity; }
  }
}
