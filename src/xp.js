import * as THREE from 'three';
import { sfx } from './audio.js';

// 경험치 구체: 적이 쓰러진 자리에서 튀어나와 바닥에 떨어지고,
// 플레이어가 가까이 오면 빨려 들어와 흡수됩니다.
const orbGeo = new THREE.OctahedronGeometry(0.13);
const orbMat = new THREE.MeshBasicMaterial({ color: 0x5ff2ff });
const haloMat = new THREE.SpriteMaterial({ color: 0x5ff2ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });

const ORB_VALUE = 5;
const RADIUS = 0.2;

export class XpOrbs {
  constructor(scene, colliders, onCollect) {
    this.scene = scene;
    this.colliders = colliders;
    this.onCollect = onCollect;
    this.orbs = [];
  }

  spawn(pos, total) {
    const n = Math.max(1, Math.min(12, Math.ceil(total / ORB_VALUE)));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(orbGeo, orbMat);
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(0.6);
      m.add(halo);
      m.position.copy(pos);
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 3;
      this.orbs.push({
        m, value: total / n, age: 0, attract: false, speed: 0,
        vel: new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 3, Math.sin(a) * sp),
      });
    }
  }

  update(dt, player) {
    const target = new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z);
    const prev = new THREE.Vector3();
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      const p = o.m.position;
      o.age += dt;
      o.m.rotation.y += dt * 4;
      const dist = p.distanceTo(target);

      if (!o.attract && o.age > 0.35 && dist < player.stats.pickupRadius) o.attract = true;

      if (o.attract) {
        o.speed = Math.min(35, o.speed + dt * 45);
        const step = Math.min(dist, o.speed * dt);
        p.add(target.clone().sub(p).normalize().multiplyScalar(step));
        if (p.distanceTo(target) < 0.6) {
          this.scene.remove(o.m);
          this.orbs.splice(i, 1);
          sfx.xp();
          this.onCollect(o.value);
        }
        continue;
      }

      // 튀어나와 떨어지는 물리
      prev.copy(p);
      o.vel.y -= 20 * dt;
      p.addScaledVector(o.vel, dt);
      if (p.y < RADIUS) {
        p.y = RADIUS;
        o.vel.y = Math.abs(o.vel.y) * 0.35;
        o.vel.x *= 0.6; o.vel.z *= 0.6;
      }
      if (this.colliders.some((c) => c.containsPoint(p))) {
        // 상자에 부딪히면 제자리에서 멈춤
        p.copy(prev);
        o.vel.set(0, 0, 0);
      }
    }
  }

  clear() {
    for (const o of this.orbs) this.scene.remove(o.m);
    this.orbs = [];
  }
}
