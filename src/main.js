import * as THREE from 'three';
import { buildLevel } from './level.js';
import { Player } from './player.js';
import { Weapon } from './weapon.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';
import { EnemyManager } from './enemies.js';
import { Effects } from './effects.js';
import { XpOrbs } from './xp.js';
import { rollCards, applyCard } from './upgrades.js';
import { Hud } from './hud.js';
import { initAudio, sfx } from './audio.js';
import { setupOptions } from './options.js';
import { loadModels } from './models.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- 렌더러 / 씬 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
scene.add(camera);

// 총은 별도 씬/카메라로 그려서 벽에 파묻히지 않게 함
const weaponScene = new THREE.Scene();
const weaponCam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 10);

addEventListener('resize', () => {
  for (const c of [camera, weaponCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- 게임 상태 ----------
// state: menu | playing | levelup | paused | over
const game = { state: 'menu', resume: null, wave: 0, score: 0, kills: 0, queue: [], spawnTimer: 0, nextWaveTimer: 0 };
// 경험치 / 레벨
const prog = { level: 1, xp: 0, next: 0, pending: 0, rerolls: 0, cards: [], inputLock: 0 };
const xpForLevel = (lv) => 40 + (lv - 1) * 25;

// ---------- 게임 객체 ----------
const level = buildLevel(scene);
const effects = new Effects(scene);
const hud = new Hud();
const player = new Player(camera, level.colliders);
const xpOrbs = new XpOrbs(scene, level.colliders, gainXp);

const enemies = new EnemyManager(scene, level, effects, {
  onKill(enemy) {
    game.score += enemy.t.score * (1 + Math.floor(game.wave / 5));
    game.kills++;
    hud.hitMarker('kill');
    xpOrbs.spawn(enemy.pos, enemy.t.xp);
    if (Math.random() < (player.health < player.maxHealth * 0.5 ? 0.3 : 0.12)) spawnPickup(enemy.pos);
  },
  onPlayerHit() {},
});

/** 공격력 배율과 흡혈을 적용해 적에게 피해 */
function dealDamage(enemy, amount, point, normal, weak) {
  const res = enemies.hit(enemy, amount * player.stats.damageMult, point, normal, weak);
  if (player.stats.lifesteal > 0 && res.dealt > 0) player.heal(res.dealt * player.stats.lifesteal);
  return res;
}

function hitFeedback(hitAny, weakAny, killAny) {
  if (!hitAny) return;
  if (!killAny) hud.hitMarker(weakAny ? 'weak' : 'normal');
  sfx.hit(weakAny);
}

const findEnemy = (obj) => {
  while (obj && !obj.userData.enemy) obj = obj.parent;
  return obj ? obj.userData.enemy : null;
};

const raycaster = new THREE.Raycaster();

/** 총알 판정: 탄마다 레이캐스트. 관통(pierce), 거리별 감쇠(falloff) 지원 */
function shoot(origin, dirs, def) {
  const ends = [];
  let hitAny = false, weakAny = false, killAny = false;
  for (const dir of dirs) {
    raycaster.set(origin, dir);
    raycaster.far = def.range;
    const hits = raycaster.intersectObjects([level.root, enemies.root], true);
    const seen = new Set();
    let pierced = 0;
    let end = null;
    for (const h of hits) {
      const enemy = findEnemy(h.object);
      const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dir.clone().negate();
      if (!enemy) {
        effects.impact(h.point, normal);
        effects.decal(h.point, normal);
        end = h.point;
        break;
      }
      if (seen.has(enemy) || !enemy.alive) continue;
      seen.add(enemy);
      let dmg = def.damage;
      if (def.falloff) {
        const [near, far, min] = def.falloff;
        const k = THREE.MathUtils.clamp((h.distance - near) / (far - near), 0, 1);
        dmg *= 1 - k * (1 - min);
      }
      const weak = !!h.object.userData.weak;
      const res = dealDamage(enemy, dmg, h.point, normal, weak);
      hitAny = true; weakAny ||= weak; killAny ||= res.killed;
      if (pierced++ >= def.pierce) { end = h.point; break; }
    }
    ends.push(end ?? origin.clone().addScaledVector(dir, Math.min(def.range, 80)));
  }
  hitFeedback(hitAny, weakAny, killAny);
  return ends;
}

/** 근접 판정: 전방 부채꼴 안의 모든 적에게 피해 */
function melee(def) {
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const fwd = camera.getWorldDirection(new THREE.Vector3());
  let hitAny = false, killAny = false;
  for (const e of [...enemies.list]) {
    const to = new THREE.Vector3().subVectors(e.pos, origin);
    const dist = to.length() - e.radius;
    if (dist > def.range) continue;
    to.normalize();
    if (dist > 0.6 && to.dot(fwd) < def.arc) continue;
    const point = e.pos.clone().addScaledVector(to, -e.radius);
    const res = dealDamage(e, def.damage, point, to.clone().negate(), false);
    hitAny = true; killAny ||= res.killed;
  }
  hitFeedback(hitAny, false, killAny);
}

const weapon = new Weapon({ camera, weaponScene, scene, effects, onShoot: shoot, onMelee: melee });

// ---------- 회복 아이템 ----------
const pickups = [];
const pickupGeo = new THREE.OctahedronGeometry(0.3);
const pickupMat = new THREE.MeshStandardMaterial({ color: 0x3dff8a, emissive: 0x1aff6a, emissiveIntensity: 1.5 });

function spawnPickup(pos) {
  const m = new THREE.Mesh(pickupGeo, pickupMat);
  m.position.set(pos.x, 0.8, pos.z);
  scene.add(m);
  pickups.push({ m, life: 20 });
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.life -= dt;
    p.m.rotation.y += dt * 2;
    p.m.position.y = 0.8 + Math.sin(p.life * 3) * 0.15;
    p.m.visible = p.life > 4 || Math.floor(p.life * 6) % 2 === 0; // 사라지기 전 깜빡임
    const dx = p.m.position.x - player.pos.x, dz = p.m.position.z - player.pos.z;
    const take = dx * dx + dz * dz < 1.6 && player.health < player.maxHealth;
    if (take) { player.heal(25); sfx.pickup(); hud.message('+25 HP', 0.8); }
    if (take || p.life <= 0) { scene.remove(p.m); pickups.splice(i, 1); }
  }
}

// ---------- 경험치 / 레벨업 ----------
function gainXp(value) {
  prog.xp += value;
  while (prog.xp >= prog.next) {
    prog.xp -= prog.next;
    prog.level++;
    prog.next = xpForLevel(prog.level);
    prog.pending++;
    if (prog.level % 3 === 0) prog.rerolls++; // 3레벨마다 리롤 +1
  }
}

function openLevelUp() {
  game.state = 'levelup';
  weapon.releaseInputs();
  prog.cards = rollCards(player);
  prog.inputLock = performance.now() + 350; // 전투 중 누르던 키로 잘못 선택되는 것 방지
  hud.showLevelUp(prog.cards, prog);
  sfx.levelUp();
}

function chooseCard(i) {
  if (game.state !== 'levelup' || performance.now() < prog.inputLock || !prog.cards[i]) return;
  applyCard(prog.cards[i], player);
  prog.pending--;
  hud.pickCard(i);
  sfx.cardPick();
  // 상태는 즉시 확정하고, 화면 전환만 잠깐 늦춰 선택 연출을 보여줌
  const next = prog.pending > 0 ? rollCards(player) : null;
  prog.cards = next ?? [];
  prog.inputLock = Infinity;
  setTimeout(() => {
    if (game.state === 'levelup') {
      if (next) {
        prog.inputLock = performance.now() + 150;
        hud.showLevelUp(next, prog);
      } else {
        hud.hideLevelUp();
        game.state = 'playing';
      }
    } else if (game.state === 'paused' && game.resume === 'levelup') {
      // 연출 도중 일시정지된 경우: 재개 시 올바른 상태로 돌아가도록 정리
      if (next) prog.inputLock = 0;
      else game.resume = null;
    }
  }, 280);
}

function rerollCards() {
  if (game.state !== 'levelup' || performance.now() < prog.inputLock || prog.rerolls <= 0) return;
  prog.rerolls--;
  prog.cards = rollCards(player);
  hud.showLevelUp(prog.cards, prog);
  sfx.reroll();
}

// ---------- 웨이브 ----------
function buildWave(n) {
  const q = [];
  for (let i = 0; i < 2 + n; i++) q.push('drone');
  for (let i = 0; i < Math.floor(n * 0.8); i++) q.push('rusher');
  for (let i = 0; i < Math.floor(n / 3); i++) q.push('heavy');
  return q.sort(() => Math.random() - 0.5);
}

function startWave() {
  game.wave++;
  game.queue = buildWave(game.wave);
  game.spawnTimer = 0.5;
  hud.message(`WAVE ${game.wave}`, 2);
  sfx.wave();
}

function pickSpawnPoint() {
  const pts = level.spawnPoints.filter((p) => Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 18);
  const list = pts.length ? pts : level.spawnPoints;
  return list[Math.floor(Math.random() * list.length)];
}

function updateWaves(dt) {
  if (game.queue.length) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      game.spawnTimer = Math.max(0.35, 1.1 - game.wave * 0.06);
      const type = game.queue.pop();
      const p = pickSpawnPoint().clone();
      p.x += (Math.random() - 0.5) * 3;
      p.z += (Math.random() - 0.5) * 3;
      enemies.spawn(type, p);
    }
  } else if (enemies.count === 0) {
    if (game.nextWaveTimer <= 0) {
      game.nextWaveTimer = 4;
      player.heal(20);
      hud.message(`WAVE ${game.wave} CLEAR`, 2.5);
    } else {
      game.nextWaveTimer -= dt;
      if (game.nextWaveTimer <= 0) startWave();
    }
  }
}

// ---------- 무기 선택 ----------
let selectedWeapon = WEAPONS[localStorage.getItem('coreBreakerWeapon')] ? localStorage.getItem('coreBreakerWeapon') : 'rifle';
function selectWeapon(id) {
  selectedWeapon = id;
  localStorage.setItem('coreBreakerWeapon', id);
  hud.selectWeaponCard(id);
}
hud.buildWeaponCards(selectWeapon);
selectWeapon(selectedWeapon);

const options = setupOptions();

// ---------- 직접 만든 모델 불러오기 (assets/models/) ----------
let modelsReady = false;
hud.el.play.disabled = true;
hud.el.play.textContent = '모델 불러오는 중...';
loadModels().then((found) => {
  const count = found.weapons.length + found.enemies.length;
  if (count > 0) {
    // glTF 금속 재질이 어둡게 보이지 않도록 반사 환경맵 적용
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    for (const s of [scene, weaponScene]) { s.environment = env; s.environmentIntensity = 0.5; }
    console.info(`[models] 커스텀 모델 ${count}개 적용 — 무기: ${found.weapons.join(', ') || '없음'} / 적: ${found.enemies.join(', ') || '없음'}`);
  }
}).finally(() => {
  modelsReady = true;
  hud.el.play.disabled = false;
  if (game.state === 'menu') hud.el.play.textContent = '클릭해서 시작';
});

// ---------- 상태 전환 ----------
function clearWorld() {
  enemies.clear();
  effects.clear();
  xpOrbs.clear();
  for (const p of pickups) scene.remove(p.m);
  pickups.length = 0;
}

function newGame() {
  clearWorld();
  player.reset();
  weapon.setWeapon(selectedWeapon);
  player.weaponSpeedMult = weapon.def.moveMult ?? 1;
  Object.assign(prog, { level: 1, xp: 0, next: xpForLevel(1), pending: 0, rerolls: 2, cards: [] });
  Object.assign(game, { resume: null, wave: 0, score: 0, kills: 0, queue: [], spawnTimer: 0, nextWaveTimer: 0 });
  hud.hideLevelUp();
  startWave();
}

function gameOver() {
  game.state = 'over';
  weapon.releaseInputs();
  const best = Math.max(game.score, Number(localStorage.getItem('coreBreakerBest') || 0));
  localStorage.setItem('coreBreakerBest', best);
  document.exitPointerLock();
  hud.show(false);
  options.close();
  hud.overlay('over', { wave: game.wave, level: prog.level, kills: game.kills, score: game.score, best });
}

/** 진행 중인 게임을 정리하고 시작 화면으로 돌아감 */
function goToMainMenu() {
  clearWorld();
  weapon.releaseInputs();
  weapon.aim = 0;
  player.aim = 0;
  updateZoom();
  Object.assign(game, { state: 'menu', resume: null });
  hud.show(false);
  hud.hideLevelUp();
  hud.el.message.classList.remove('show');
  options.close();
  hud.overlay('menu');
}

hud.el.mainMenuBtn.addEventListener('click', () => {
  // 일시정지 중에는 진행 상황이 사라지므로 한 번 더 확인
  if (game.state === 'paused' && !hud.el.mainMenuBtn.classList.contains('confirm')) {
    hud.setMainMenuConfirm(true);
    return;
  }
  goToMainMenu();
});

hud.el.play.addEventListener('click', () => {
  if (!modelsReady) return;
  initAudio();
  if (game.state === 'menu' || game.state === 'over') newGame();
  renderer.domElement.requestPointerLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    hud.overlay(null);
    hud.show(true);
    if (game.resume === 'levelup') {
      game.state = 'levelup';
      prog.inputLock = performance.now() + 200;
      hud.showLevelUp(prog.cards, prog);
    } else {
      game.state = 'playing';
    }
    game.resume = null;
  } else if (game.state === 'playing' || game.state === 'levelup') {
    game.resume = game.state;
    game.state = 'paused';
    weapon.releaseInputs();
    hud.hideLevelUp();
    options.close();
    hud.overlay('paused');
  }
});

// ---------- 입력 ----------
addEventListener('mousemove', (e) => {
  if (game.state !== 'playing') return;
  player.look(e.movementX, e.movementY);
  weapon.addSway(e.movementX, e.movementY);
});
addEventListener('mousedown', (e) => {
  if (game.state !== 'playing') return;
  if (e.button === 0) weapon.pressTrigger();
  if (e.button === 2) {
    if (weapon.isMelee) weapon.tryDash(player); // 근접무기: 우클릭 돌진
    else weapon.aiming = true;                  // 총기: 우클릭 정조준
  }
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) weapon.trigger = false;
  if (e.button === 2) weapon.aiming = false;
});
addEventListener('contextmenu', (e) => e.preventDefault());

const DIGITS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4 };
addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  const n = DIGITS[e.code];
  if (game.state === 'playing') {
    if (e.code === 'KeyR') weapon.reload();
  } else if (game.state === 'levelup') {
    if (n !== undefined && n < 3) chooseCard(n);
    if (e.code === 'KeyR') rerollCards();
  } else if ((game.state === 'menu' || game.state === 'over') && !options.isOpen()) {
    if (n !== undefined) selectWeapon(WEAPON_ORDER[n]);
  }
});

// ---------- 정조준 줌 ----------
const BASE_FOV = 75, WEAPON_FOV = 60;
function updateZoom() {
  const fov = THREE.MathUtils.lerp(BASE_FOV, weapon.def.adsFov ?? BASE_FOV, weapon.aim);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
    weaponCam.fov = THREE.MathUtils.lerp(WEAPON_FOV, WEAPON_FOV * 0.75, weapon.aim);
    weaponCam.updateProjectionMatrix();
  }
}

// ---------- 메인 루프 ----------
const clock = new THREE.Clock();
let menuAngle = 0;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);

  if (game.state === 'playing') {
    player.update(dt);
    camera.updateMatrixWorld();
    weapon.update(dt, player);
    player.aim = weapon.aim;
    updateZoom();
    enemies.update(dt, player);
    xpOrbs.update(dt, player);
    updatePickups(dt);
    updateWaves(dt);
    effects.update(dt);
    hud.update(dt, { player, weapon, wave: game.wave, remaining: enemies.count + game.queue.length, score: game.score, prog });
    if (player.health <= 0) gameOver();
    else if (prog.pending > 0) openLevelUp();
  } else if (game.state === 'menu') {
    // 메뉴 화면: 경기장을 천천히 회전하며 보여줌
    menuAngle += dt * 0.1;
    camera.position.set(Math.sin(menuAngle) * 24, 9, Math.cos(menuAngle) * 24);
    camera.lookAt(0, 1, 0);
  }

  renderer.clear();
  renderer.render(scene, camera);
  if (game.state !== 'menu') {
    renderer.clearDepth();
    renderer.render(weaponScene, weaponCam);
  }
  requestAnimationFrame(frame);
}
frame();
