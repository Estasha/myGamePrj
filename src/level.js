import * as THREE from 'three';

export const ARENA_HALF = 32;

function canvasTexture(draw, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, s, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = Math.random() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}

const floorTex = canvasTexture((g, s) => {
  g.fillStyle = '#2a2e36';
  g.fillRect(0, 0, s, s);
  speckle(g, s, 3000, 0.12);
  g.strokeStyle = 'rgba(70, 190, 255, 0.35)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, s - 2, s - 2);
  g.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  g.beginPath();
  g.moveTo(s / 2, 0); g.lineTo(s / 2, s);
  g.moveTo(0, s / 2); g.lineTo(s, s / 2);
  g.stroke();
});

const wallTex = canvasTexture((g, s) => {
  g.fillStyle = '#3b414d';
  g.fillRect(0, 0, s, s);
  speckle(g, s, 1500, 0.1);
  g.strokeStyle = '#22262e';
  g.lineWidth = 6;
  g.strokeRect(4, 4, s - 8, s - 8);
  g.fillStyle = '#545c6b';
  for (const [x, y] of [[16, 16], [s - 16, 16], [16, s - 16], [s - 16, s - 16]]) {
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.2)';
  g.fillRect(30, s * 0.45, s - 60, 18);
});

const crateTex = canvasTexture((g, s) => {
  g.fillStyle = '#5b6474';
  g.fillRect(0, 0, s, s);
  speckle(g, s, 1500, 0.12);
  g.strokeStyle = '#2a2f38';
  g.lineWidth = 14;
  g.strokeRect(7, 7, s - 14, s - 14);
  g.lineWidth = 6;
  for (let x = 50; x < s - 30; x += 40) {
    g.beginPath(); g.moveTo(x, 20); g.lineTo(x, s - 20); g.stroke();
  }
  // 경고 줄무늬
  g.save();
  g.beginPath(); g.rect(14, s - 52, s - 28, 30); g.clip();
  for (let x = -45, i = 0; x < s + 45; x += 15, i++) {
    g.fillStyle = i % 2 === 0 ? '#f2a516' : '#151515';
    g.beginPath();
    g.moveTo(x, s - 22); g.lineTo(x + 15, s - 22); g.lineTo(x + 45, s - 52); g.lineTo(x + 30, s - 52);
    g.fill();
  }
  g.restore();
});

const pillarTex = canvasTexture((g, s) => {
  g.fillStyle = '#4a4f57';
  g.fillRect(0, 0, s, s);
  speckle(g, s, 4000, 0.15);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < s; y += 64) g.fillRect(0, y, s, 3);
});

function texFor(base, rx, ry) {
  const t = base.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function buildLevel(scene) {
  const root = new THREE.Group();
  root.name = 'level';
  scene.add(root);
  const colliders = [];

  scene.background = new THREE.Color(0x0a0e18);
  scene.fog = new THREE.Fog(0x0a0e18, 35, 95);

  // 조명
  scene.add(new THREE.HemisphereLight(0x9ab4ff, 0x1a1c26, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1dd, 1.8);
  sun.position.set(18, 40, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -40;
  sc.right = sc.top = 40;
  sc.near = 1; sc.far = 100;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // 바닥
  const size = ARENA_HALF * 2;
  const floorMat = new THREE.MeshStandardMaterial({ map: texFor(floorTex, size / 4, size / 4), roughness: 0.85, metalness: 0.1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const mats = {
    wall: (w, h) => new THREE.MeshStandardMaterial({ map: texFor(wallTex, Math.max(1, w / 4), Math.max(1, h / 4)), roughness: 0.8, metalness: 0.2 }),
    crate: () => new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.6, metalness: 0.35 }),
    pillar: (w, h) => new THREE.MeshStandardMaterial({ map: texFor(pillarTex, Math.max(1, w / 2), Math.max(1, h / 2)), roughness: 0.9 }),
  };

  function box(kind, x, z, w, h, d, y = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[kind](Math.max(w, d), h));
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    mesh.updateMatrixWorld();
    colliders.push(new THREE.Box3().setFromObject(mesh));
    return mesh;
  }

  // 외벽
  const H = 7;
  box('wall', 0, -ARENA_HALF - 0.5, size + 2, H, 1);
  box('wall', 0, ARENA_HALF + 0.5, size + 2, H, 1);
  box('wall', -ARENA_HALF - 0.5, 0, 1, H, size);
  box('wall', ARENA_HALF + 0.5, 0, 1, H, size);

  // 벽면 네온 띠 (장식, 충돌 없음)
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x3ab8ff });
  const stripH = new THREE.BoxGeometry(size, 0.12, 0.05);
  const stripV = new THREE.BoxGeometry(0.05, 0.12, size);
  for (const y of [1.0, 5.2]) {
    const a = new THREE.Mesh(stripH, stripMat); a.position.set(0, y, -ARENA_HALF + 0.03); scene.add(a);
    const b = new THREE.Mesh(stripH, stripMat); b.position.set(0, y, ARENA_HALF - 0.03); scene.add(b);
    const c = new THREE.Mesh(stripV, stripMat); c.position.set(-ARENA_HALF + 0.03, y, 0); scene.add(c);
    const d = new THREE.Mesh(stripV, stripMat); d.position.set(ARENA_HALF - 0.03, y, 0); scene.add(d);
  }

  // 중앙 기둥 4개
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('pillar', sx * 7, sz * 7, 2, 6, 2);

  // 낮은 엄폐벽
  box('wall', 0, 15, 10, 1.3, 1);
  box('wall', 0, -15, 10, 1.3, 1);
  box('wall', 15, 0, 1, 1.3, 10);
  box('wall', -15, 0, 1, 1.3, 10);

  // 상자들 [x, z, 크기, 높이, (쌓기 y)]
  const crates = [
    [-20, -20, 2, 2], [-18, -20, 2, 2], [-20, -18, 2, 2], [-20, -20, 2, 2, 2],
    [20, 20, 2, 2], [18, 20, 2, 2], [20, 18, 2, 2], [20, 20, 2, 2, 2],
    [21, -19, 3, 3], [-21, 19, 3, 3],
    [10, -24, 2, 2], [-10, 24, 2, 2], [24, 9, 2, 2], [-24, -9, 2, 2],
    [4, 22, 1.5, 1.5], [-4, -22, 1.5, 1.5], [22, -4, 1.5, 1.5], [-22, 4, 1.5, 1.5],
    [-12, -6, 2, 1.2], [12, 6, 2, 1.2],
  ];
  for (const [x, z, s, h, y = 0] of crates) box('crate', x, z, s, h, s, y);

  // 적 스폰 지점
  const spawnPoints = [
    [-27, -27], [27, -27], [-27, 27], [27, 27],
    [0, -28], [0, 28], [-28, 0], [28, 0],
    [-14, -27], [14, 27], [27, -14], [-27, 14],
  ].map(([x, z]) => new THREE.Vector3(x, 2, z));

  return { root, colliders, spawnPoints };
}
