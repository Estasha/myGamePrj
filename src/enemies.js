import * as THREE from 'three';
import { sfx } from './audio.js';
import { ARENA_HALF } from './level.js';
import { createEnemyModel, setFlash } from './models.js';

export const TYPES = {
  // 원거리 사격 드론
  drone:  { hp: 60,  speed: 4.5, color: 0x4a7cff, eye: 0x7fd8ff, size: 0.55, hover: 2.0, keepDist: 11, fireRate: [1.3, 2.4], shotDamage: 9,  shotSpeed: 20, score: 100, xp: 10 },
  // 근접 돌격 드론
  rusher: { hp: 35,  speed: 8.5, color: 0xff4636, eye: 0xffd23f, size: 0.45, hover: 1.2, melee: true, meleeDamage: 16, score: 150, xp: 12 },
  // 느리고 단단한 중형 드론 (3발 연사)
  heavy:  { hp: 260, speed: 2.6, color: 0x9a52ff, eye: 0xff7af0, size: 0.95, hover: 2.8, keepDist: 15, fireRate: [1.8, 2.6], shotDamage: 12, shotSpeed: 16, burst: 3, score: 400, xp: 45 },
};

const bodyGeo = new THREE.IcosahedronGeometry(1, 0);
const ringGeo = new THREE.TorusGeometry(1.35, 0.09, 6, 24);
const eyeGeo = new THREE.SphereGeometry(0.42, 16, 12);
const finGeo = new THREE.BoxGeometry(0.15, 0.7, 0.9);
const shotGeo = new THREE.SphereGeometry(0.16, 10, 8);
const ringMat = new THREE.MeshStandardMaterial({ color: 0x1c2130, metalness: 0.8, roughness: 0.3 });

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

class Enemy {
  constructor(type, pos) {
    const t = TYPES[type];
    this.type = type;
    this.t = t;
    this.hp = t.hp;
    this.alive = true;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.time = Math.random() * 10;
    this.spawnAnim = 0;
    this.fireCd = 1 + Math.random() * 1.5;
    this.burstLeft = 0;
    this.meleeCd = 0;
    this.losTimer = 0;
    this.hasLos = false;
    this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 1 + Math.random() * 2;
    this.flash = 0;
    this.wasFlashing = false;

    const g = new THREE.Group();
    g.userData.enemy = this;
    g.position.copy(this.pos);
    g.scale.setScalar(0.01);
    this.mesh = g;

    // assets/models/ 에 직접 만든 모델이 있으면 사용 (크기는 모델 자체 크기 그대로)
    const custom = createEnemyModel(type);
    if (custom) {
      g.add(custom.root);
      this.customMaterials = custom.materials;
      this.mixer = custom.mixer;
      this.ring = null;
      this.baseScale = 1;
      return;
    }

    // 기본 도형 모델
    this.baseScale = t.size;
    this.bodyMat = new THREE.MeshStandardMaterial({ color: t.color, metalness: 0.5, roughness: 0.35, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: t.eye, emissive: t.eye, emissiveIntensity: 2.2 });
    const body = new THREE.Mesh(bodyGeo, this.bodyMat);
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
    eye.position.z = 0.78;
    eye.userData.weak = true; // 약점
    g.add(body, this.ring, eye);
    if (t.melee) {
      for (const s of [-1, 1]) {
        const fin = new THREE.Mesh(finGeo, this.bodyMat);
        fin.position.set(s * 0.95, 0, -0.2);
        fin.rotation.z = s * 0.4;
        g.add(fin);
      }
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  get radius() { return this.t.size * 1.1; }

  /** 피격 번쩍임 적용 (상태가 바뀔 때만) */
  applyFlash() {
    const on = this.flash > 0;
    if (this.customMaterials) {
      if (on !== this.wasFlashing) setFlash(this.customMaterials, on);
    } else {
      this.bodyMat.emissiveIntensity = on ? 0.9 : 0;
    }
    this.wasFlashing = on;
  }

  dispose() {
    if (this.customMaterials) for (const m of this.customMaterials) m.dispose();
    else { this.bodyMat.dispose(); this.eyeMat.dispose(); }
  }
}

export class EnemyManager {
  constructor(scene, level, effects, { onKill, onPlayerHit }) {
    this.scene = scene;
    this.level = level;
    this.effects = effects;
    this.onKill = onKill;
    this.onPlayerHit = onPlayerHit;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.list = [];
    this.shots = [];
    this.ray = new THREE.Raycaster();
    this.box = new THREE.Box3();
  }

  get count() { return this.list.length; }

  spawn(type, pos) {
    const e = new Enemy(type, pos);
    this.root.add(e.mesh);
    this.list.push(e);
    this.effects.explosion(pos, TYPES[type].eye, 0.4);
    return e;
  }

  blocked(p, r) {
    this.box.min.set(p.x - r, p.y - r, p.z - r);
    this.box.max.set(p.x + r, p.y + r, p.z + r);
    for (const c of this.level.colliders) if (c.intersectsBox(this.box)) return true;
    return false;
  }

  lineOfSight(from, to) {
    tmp.subVectors(to, from);
    const dist = tmp.length();
    this.ray.set(from, tmp.normalize());
    this.ray.far = dist;
    return this.ray.intersectObject(this.level.root, true).length === 0;
  }

  /** 피해를 주고 { killed, dealt(실제로 깎인 체력) } 반환. 약점이면 2배 */
  hit(enemy, damage, point, normal, weak) {
    if (!enemy.alive) return { killed: false, dealt: 0 };
    const amount = weak ? damage * 2 : damage;
    const dealt = Math.min(enemy.hp, amount);
    enemy.hp -= amount;
    enemy.flash = 0.08;
    this.effects.impact(point, normal, enemy.t.eye, 5);
    if (enemy.hp <= 0) {
      this.kill(enemy);
      return { killed: true, dealt };
    }
    return { killed: false, dealt };
  }

  kill(enemy) {
    enemy.alive = false;
    this.effects.explosion(enemy.pos, enemy.t.color, enemy.t.size * 1.6);
    sfx.explode();
    this.root.remove(enemy.mesh);
    enemy.dispose();
    this.list.splice(this.list.indexOf(enemy), 1);
    this.onKill(enemy);
  }

  fireShot(enemy, target) {
    const t = enemy.t;
    const from = tmp2.copy(enemy.pos).add(tmp.subVectors(target, enemy.pos).normalize().multiplyScalar(t.size + 0.3));
    const dir = new THREE.Vector3().subVectors(target, from).normalize();
    dir.x += (Math.random() - 0.5) * 0.06;
    dir.y += (Math.random() - 0.5) * 0.04;
    dir.z += (Math.random() - 0.5) * 0.06;
    dir.normalize();
    const m = new THREE.Mesh(shotGeo, new THREE.MeshBasicMaterial({ color: t.eye }));
    m.position.copy(from);
    this.scene.add(m);
    this.shots.push({ m, vel: dir.multiplyScalar(t.shotSpeed), life: 4, damage: t.shotDamage, color: t.eye });
    const d = from.distanceTo(target);
    sfx.enemyShot(Math.max(0.15, 1 - d / 40));
  }

  update(dt, player) {
    const eye = player.eyePosition();
    const playerCenter = tmp2.set(player.pos.x, player.pos.y + 1, player.pos.z).clone();

    for (const e of [...this.list]) {
      const t = e.t;
      e.time += dt;
      e.spawnAnim = Math.min(1, e.spawnAnim + dt * 2);
      e.flash = Math.max(0, e.flash - dt);
      e.applyFlash();
      e.mixer?.update(dt); // 커스텀 모델 애니메이션

      const toPlayer = new THREE.Vector3().subVectors(eye, e.pos);
      const dist = toPlayer.length();
      const flatDir = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
      const perp = new THREE.Vector3(-flatDir.z, 0, flatDir.x);

      e.losTimer -= dt;
      if (e.losTimer <= 0) {
        e.losTimer = 0.25;
        e.hasLos = this.lineOfSight(e.pos, eye);
      }
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) { e.strafe *= -1; e.strafeTimer = 1.2 + Math.random() * 2; }

      // 이동 방향 결정
      const want = new THREE.Vector3();
      if (t.melee) {
        want.copy(flatDir).addScaledVector(perp, e.strafe * (dist > 6 ? 0.45 : 0));
      } else if (!e.hasLos || dist > t.keepDist + 3) {
        want.copy(flatDir).addScaledVector(perp, e.strafe * 0.35);
      } else if (dist < t.keepDist - 3) {
        want.copy(flatDir).negate().addScaledVector(perp, e.strafe * 0.6);
      } else {
        want.copy(perp).multiplyScalar(e.strafe);
      }
      // 다른 적과 겹치지 않도록 밀어내기
      for (const o of this.list) {
        if (o === e) continue;
        tmp.subVectors(e.pos, o.pos); tmp.y = 0;
        const d = tmp.length();
        const minD = e.radius + o.radius + 0.4;
        if (d < minD && d > 0.001) want.addScaledVector(tmp.normalize(), (minD - d) * 2);
      }
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(t.speed);
      e.vel.lerp(want, 1 - Math.exp(-4 * dt));

      const r = e.radius;
      e.pos.x += e.vel.x * dt;
      if (this.blocked(e.pos, r)) { e.pos.x -= e.vel.x * dt; e.vel.x = 0; e.strafeTimer = Math.min(e.strafeTimer, 0.3); }
      e.pos.z += e.vel.z * dt;
      if (this.blocked(e.pos, r)) { e.pos.z -= e.vel.z * dt; e.vel.z = 0; e.strafeTimer = Math.min(e.strafeTimer, 0.3); }
      const lim = ARENA_HALF - r - 0.2;
      e.pos.x = THREE.MathUtils.clamp(e.pos.x, -lim, lim);
      e.pos.z = THREE.MathUtils.clamp(e.pos.z, -lim, lim);

      const targetY = (t.melee ? player.pos.y + t.hover : t.hover) + Math.sin(e.time * 2) * 0.25;
      const ny = e.pos.y + (targetY - e.pos.y) * Math.min(1, dt * 3);
      const oldY = e.pos.y;
      e.pos.y = ny;
      if (this.blocked(e.pos, r)) e.pos.y = oldY;

      // 메시 갱신
      e.mesh.position.copy(e.pos);
      e.mesh.lookAt(eye);
      e.mesh.scale.setScalar(e.baseScale * (0.01 + 0.99 * e.spawnAnim));
      if (e.ring) e.ring.rotation.z += dt * (t.melee ? 9 : 3);

      if (e.spawnAnim < 1) continue;

      // 공격
      if (t.melee) {
        e.meleeCd -= dt;
        if (e.pos.distanceTo(playerCenter) < r + 1.0 && e.meleeCd <= 0) {
          e.meleeCd = 0.9;
          player.damage(t.meleeDamage);
          this.onPlayerHit();
          e.vel.copy(flatDir).multiplyScalar(-10); // 튕겨나기
        }
      } else {
        e.fireCd -= dt;
        if (e.burstLeft > 0 && e.fireCd <= 0) {
          e.burstLeft--;
          e.fireCd = e.burstLeft > 0 ? 0.15 : THREE.MathUtils.randFloat(...t.fireRate);
          this.fireShot(e, playerCenter);
        } else if (e.fireCd <= 0) {
          if (e.hasLos && dist < 45) {
            e.burstLeft = t.burst ?? 1;
            e.fireCd = 0;
          } else e.fireCd = 0.3;
        }
      }
    }

    // 적 탄환
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.m.position.addScaledVector(s.vel, dt);
      const p = s.m.position;
      // 플레이어 판정: 발~눈 선분까지의 거리
      const cy = THREE.MathUtils.clamp(p.y, player.pos.y + 0.2, player.pos.y + player.eye);
      const dx = p.x - player.pos.x, dz = p.z - player.pos.z, dy = p.y - cy;
      let remove = false;
      if (dx * dx + dy * dy + dz * dz < 0.5 * 0.5) {
        player.damage(s.damage);
        this.onPlayerHit();
        remove = true;
      } else if (s.life <= 0 || p.y < 0 || this.level.colliders.some((c) => c.containsPoint(p))) {
        this.effects.impact(p.clone(), s.vel.clone().normalize().negate(), s.color, 5);
        remove = true;
      }
      if (remove) {
        this.scene.remove(s.m);
        s.m.material.dispose();
        this.shots.splice(i, 1);
      }
    }
  }

  clear() {
    for (const e of this.list) { this.root.remove(e.mesh); e.dispose(); }
    for (const s of this.shots) this.scene.remove(s.m);
    this.list = [];
    this.shots = [];
  }
}
