import * as THREE from 'three';
import { sfx } from './audio.js';
import { WEAPONS } from './weapons.js';
import { createWeaponModel } from './models.js';

const SWING_TIME = 0.3;

function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,230,1)');
  grd.addColorStop(0.3, 'rgba(255,200,90,0.9)');
  grd.addColorStop(1, 'rgba(255,120,0,0)');
  x.fillStyle = grd;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Weapon {
  /**
   * @param {object} o
   * @param {THREE.Camera} o.camera       월드 카메라
   * @param {THREE.Scene} o.weaponScene   무기 전용 씬 (벽 뚫림 방지용으로 따로 렌더)
   * @param {THREE.Scene} o.scene         월드 씬
   * @param {(origin, dirs, def) => THREE.Vector3[]} o.onShoot  총알 판정 → 각 탄의 끝점 반환
   * @param {(def) => void} o.onMelee     근접 공격 판정
   */
  constructor({ camera, weaponScene, scene, effects, onShoot, onMelee }) {
    this.camera = camera;
    this.weaponScene = weaponScene;
    this.effects = effects;
    this.onShoot = onShoot;
    this.onMelee = onMelee;

    weaponScene.add(new THREE.HemisphereLight(0xb8c8ff, 0x202030, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1, 2, 1);
    weaponScene.add(key);

    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false;

    // 월드를 비추는 총구 화염 조명 (항상 존재, 세기만 조절 → 셰이더 재컴파일 방지)
    this.worldLight = new THREE.PointLight(0xffb050, 0, 12, 2);
    scene.add(this.worldLight);

    this.rest = new THREE.Vector3();
    this.aimPos = new THREE.Vector3();
    this.setWeapon('rifle');
  }

  setWeapon(id) {
    if (this.model) this.weaponScene.remove(this.model);
    this.id = id;
    this.def = WEAPONS[id];
    // assets/models/ 에 직접 만든 모델이 있으면 사용, 없으면 기본 도형 모델
    const custom = createWeaponModel(id, !!this.def.melee);
    const { group, muzzle } = custom ?? this.def.build();
    const sightHeight = custom?.sightHeight ?? this.def.sightHeight;
    this.model = group;
    this.muzzle = muzzle;
    this.weaponScene.add(group);
    if (muzzle) {
      this.flash.position.copy(muzzle.position);
      this.flash.scale.setScalar(this.def.flash);
      group.add(this.flash);
    }
    this.rest.set(...this.def.rest);
    this.aimPos.set(0, -sightHeight, this.def.aimZ);
    this.reset();
  }

  get magSize() { return this.def.mag ?? 0; }
  get isMelee() { return !!this.def.melee; }

  reset() {
    this.ammo = this.def.mag ?? Infinity;
    this.cooldown = 0;
    this.reloading = 0;
    this.trigger = false;
    this.triggerQueued = false; // 반자동 무기: 클릭 1번 = 1발
    this.aiming = false;
    this.aim = 0;
    this.kick = 0;
    this.flashTime = 0;
    this.sway = new THREE.Vector2();
    this.spread = 0;
    this.swing = 0;
    this.swingSide = 1;
    this.dashCd = 0;
    this.model.visible = true;
  }

  releaseInputs() {
    this.trigger = false;
    this.triggerQueued = false;
    this.aiming = false;
  }

  pressTrigger() { this.trigger = true; this.triggerQueued = true; }

  addSway(dx, dy) {
    this.sway.x = THREE.MathUtils.clamp(this.sway.x - dx * 0.00012, -0.04, 0.04);
    this.sway.y = THREE.MathUtils.clamp(this.sway.y + dy * 0.00012, -0.04, 0.04);
  }

  reload() {
    if (this.isMelee || this.reloading > 0 || this.ammo === this.def.mag) return;
    this.reloading = this.def.reload;
    sfx.reload();
  }

  tryDash(player) {
    const d = this.def.dash;
    if (!d || this.dashCd > 0) return;
    this.dashCd = d.cooldown;
    player.dash(d.speed, d.time);
    sfx.dash();
  }

  muzzleWorld(out = new THREE.Vector3()) {
    // 무기 씬의 카메라는 원점/무회전이므로 총구 위치 = 카메라 로컬 좌표
    this.model.updateMatrixWorld();
    this.muzzle.getWorldPosition(out);
    return this.camera.localToWorld(out);
  }

  // 현재 탄퍼짐 (정조준 시 무기별 비율로 감소)
  currentSpread(player) {
    const d = this.def;
    if (d.melee) return 0;
    const s = d.hipSpread + this.spread + player.moveAmount * 0.02 + (player.onGround ? 0 : 0.04);
    return s * (1 - (1 - d.adsSpread) * this.aim) + (d.scope ? 0 : 0.0005);
  }

  fire(player) {
    const d = this.def;
    this.cooldown = d.interval;
    this.triggerQueued = false;

    if (d.melee) {
      this.swing = SWING_TIME;
      this.swingSide *= -1;
      sfx.swing();
      this.onMelee(d);
      return;
    }

    this.ammo--;
    this.kick = 1;
    this.flashTime = 0.05;
    this.flash.material.rotation = Math.random() * Math.PI;
    sfx.shoot(d.sound);

    const spread = this.currentSpread(player);
    const dirs = [];
    for (let i = 0; i < d.pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      dirs.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyQuaternion(this.camera.quaternion));
    }
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const ends = this.onShoot(origin, dirs, d);

    const muzzle = this.muzzleWorld();
    for (const end of ends) this.effects.tracer(muzzle, end);

    this.spread = Math.min(d.maxBloom, this.spread + d.bloom);
    const recoilScale = 1 - 0.4 * this.aim;
    player.recoil += d.recoil * (0.8 + Math.random() * 0.4) * recoilScale;
    player.yaw += (Math.random() - 0.5) * d.recoil * 0.5 * recoilScale;
  }

  update(dt, player) {
    const d = this.def;
    this.cooldown -= dt;
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.spread = Math.max(0, this.spread - dt * d.bloomDecay);

    const wantsFire = d.semi ? this.triggerQueued : this.trigger;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) { this.reloading = 0; this.ammo = d.mag; }
    } else if (wantsFire && this.cooldown <= 0) {
      if (this.ammo > 0) this.fire(player);
      else { this.cooldown = 0.25; this.triggerQueued = false; sfx.empty(); this.reload(); }
    }

    // 정조준 진행도 (근접무기 불가, 재장전 중에는 풀림)
    const aimTarget = this.aiming && !d.melee && this.reloading <= 0 ? 1 : 0;
    this.aim += (aimTarget - this.aim) * Math.min(1, dt * 12);
    const a = this.aim;

    // 모델 애니메이션: 정조준, 반동, 흔들림, 재장전, 베기
    this.kick = Math.max(0, this.kick - dt * 14);
    this.swing = Math.max(0, this.swing - dt);
    this.sway.multiplyScalar(Math.exp(-8 * dt));
    const t = player.bobTime;
    const m = player.moveAmount * (1 - 0.85 * a);
    const sw = 1 - 0.7 * a;
    const r = this.reloading > 0 ? Math.sin((1 - this.reloading / d.reload) * Math.PI) : 0;
    const s = this.swing > 0 ? Math.sin((1 - this.swing / SWING_TIME) * Math.PI) : 0;
    const lerp = THREE.MathUtils.lerp;
    this.model.position.set(
      lerp(this.rest.x, this.aimPos.x, a) + this.sway.x * sw + Math.cos(t * 0.5) * 0.012 * m - s * 0.25 * this.swingSide,
      lerp(this.rest.y, this.aimPos.y, a) + this.sway.y * sw + Math.abs(Math.sin(t * 0.5)) * 0.012 * m - r * 0.18 + s * 0.08,
      lerp(this.rest.z, this.aimPos.z, a) + this.kick * (0.06 - 0.03 * a) - s * 0.1,
    );
    this.model.rotation.set(
      this.kick * (0.08 - 0.06 * a) + r * 0.6 - s * 0.5,
      this.sway.x * 2 * sw + s * 1.1 * this.swingSide,
      r * 0.5 + s * 0.9 * this.swingSide,
    );
    // 저격총: 완전히 정조준하면 총을 숨기고 스코프 화면 표시
    this.model.visible = !(d.scope && a > 0.85);

    this.flashTime -= dt;
    this.flash.visible = this.flashTime > 0 && this.model.visible;
    this.worldLight.intensity = this.flashTime > 0 ? 25 : 0;
    if (this.flashTime > 0 && this.muzzle) this.muzzleWorld(this.worldLight.position);
  }
}
