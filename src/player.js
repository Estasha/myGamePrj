import * as THREE from 'three';
import { sfx } from './audio.js';
import { ARENA_HALF } from './level.js';
import { armorReduction } from './upgrades.js';

const WALK = 5.5;
const SPRINT = 9;
const JUMP = 7.2;
const GRAVITY = 22;

export class Player {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    this.radius = 0.4;
    this.height = 1.8;
    this.eye = 1.62;
    this.keys = new Set();
    this.sensitivity = 0.0022;
    this.box = new THREE.Box3();
    this.reset();

    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  reset() {
    this.pos = new THREE.Vector3(0, 0, 3);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.recoil = 0;
    this.onGround = true;
    this.health = 100;
    this.maxHealth = 100;
    this.bobTime = 0;
    this.bob = 0;
    this.moveAmount = 0;      // 0~1, 무기 흔들림/탄퍼짐에 사용
    this.aim = 0;             // 정조준 진행도 0~1 (무기에서 매 프레임 전달)
    this.weaponSpeedMult = 1; // 무기별 이동속도 보정
    this.dashTime = 0;
    this.hurtTime = 0;
    // 레벨업 카드로 오르는 능력치
    this.stats = { damageMult: 1, speedMult: 1, jumpMult: 1, armor: 0, lifesteal: 0, pickupRadius: 4.5 };
    this.keys?.clear();
  }

  look(dx, dy) {
    const s = this.sensitivity * (1 - 0.45 * this.aim); // 정조준 시 감도 감소
    this.yaw -= dx * s;
    this.pitch -= dy * s;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
  }

  eyePosition(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
  }

  collides(p) {
    // 발 밑 0.05는 무시 → 상자 위에 서 있을 때 수평 이동이 막히지 않음
    this.box.min.set(p.x - this.radius, p.y + 0.05, p.z - this.radius);
    this.box.max.set(p.x + this.radius, p.y + this.height, p.z + this.radius);
    let top = null;
    for (const c of this.colliders) {
      if (c.intersectsBox(this.box)) top = Math.max(top ?? -Infinity, c.max.y);
    }
    return top;
  }

  damage(amount) {
    if (this.health <= 0) return;
    this.health = Math.max(0, this.health - amount * (1 - armorReduction(this.stats.armor)));
    this.hurtTime = 0.35;
    sfx.hurt();
  }

  heal(amount) {
    if (this.health <= 0) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /** 바라보는 수평 방향으로 순간 돌진 */
  dash(speed, time) {
    const dir = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.vel.x = dir.x * speed;
    this.vel.z = dir.z * speed;
    this.dashTime = time;
  }

  update(dt) {
    const k = this.keys;
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight')) && fwd > 0 && this.aim < 0.3;
    const speed = (sprint ? SPRINT : WALK) * (1 - 0.45 * this.aim) * this.stats.speedMult * this.weaponSpeedMult;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wish = new THREE.Vector3(-sin * fwd + cos * side, 0, -cos * fwd - sin * side);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

    if (this.dashTime > 0) {
      this.dashTime -= dt; // 돌진 중에는 입력으로 속도를 덮어쓰지 않음
    } else {
      const accel = this.onGround ? 14 : 3;
      const f = 1 - Math.exp(-accel * dt);
      this.vel.x += (wish.x - this.vel.x) * f;
      this.vel.z += (wish.z - this.vel.z) * f;
    }

    if (this.onGround && k.has('Space')) {
      this.vel.y = JUMP * this.stats.jumpMult;
      this.onGround = false;
    }
    this.vel.y -= GRAVITY * dt;

    // 축별로 이동 → 벽을 따라 미끄러짐
    const p = this.pos;
    p.x += this.vel.x * dt;
    if (this.collides(p) !== null) { p.x -= this.vel.x * dt; this.vel.x = 0; }
    p.z += this.vel.z * dt;
    if (this.collides(p) !== null) { p.z -= this.vel.z * dt; this.vel.z = 0; }

    const wasGround = this.onGround;
    const fallSpeed = this.vel.y;
    p.y += this.vel.y * dt;
    this.onGround = false;
    const top = this.collides(p);
    if (top !== null) {
      if (this.vel.y < 0) { p.y = top; this.onGround = true; }
      else p.y -= this.vel.y * dt;
      this.vel.y = 0;
    }
    if (p.y <= 0) { p.y = 0; this.vel.y = 0; this.onGround = true; }
    if (!wasGround && this.onGround && fallSpeed < -6) sfx.jumpLand();

    // 점프력이 높아져도 경기장 밖으로 넘어가지 않도록 제한
    const lim = ARENA_HALF - this.radius;
    p.x = THREE.MathUtils.clamp(p.x, -lim, lim);
    p.z = THREE.MathUtils.clamp(p.z, -lim, lim);

    // 걷기 흔들림
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.moveAmount = Math.min(1, hSpeed / WALK);
    if (this.onGround && hSpeed > 0.5) this.bobTime += dt * Math.min(hSpeed, SPRINT * 1.2) * 1.6;
    const targetBob = this.onGround ? Math.sin(this.bobTime) * 0.05 * this.moveAmount : 0;
    this.bob += (targetBob - this.bob) * Math.min(1, dt * 12);

    this.recoil *= Math.exp(-9 * dt);
    this.hurtTime = Math.max(0, this.hurtTime - dt);

    this.camera.position.set(p.x, p.y + this.eye + this.bob, p.z);
    this.camera.rotation.set(Math.min(1.55, this.pitch + this.recoil), this.yaw, 0);
  }
}
