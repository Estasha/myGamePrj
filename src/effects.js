import * as THREE from 'three';

// 파티클, 탄흔, 예광탄, 폭발 등 시각 효과
const sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
const debrisGeo = new THREE.TetrahedronGeometry(0.12);
const decalGeo = new THREE.CircleGeometry(0.07, 8);
const decalMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
const blastGeo = new THREE.SphereGeometry(1, 16, 12);
const matCache = new Map();

function glowMat(color) {
  if (!matCache.has(color)) {
    matCache.set(color, new THREE.MeshBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  }
  return matCache.get(color);
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.decals = [];
    this.transient = []; // 예광탄, 폭발 구체
  }

  spawnParticle(geo, color, pos, vel, life, gravity = 14) {
    const m = new THREE.Mesh(geo, glowMat(color));
    m.position.copy(pos);
    m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    this.scene.add(m);
    this.particles.push({ m, vel, life, max: life, gravity });
  }

  impact(point, normal, color = 0xffc566, count = 7) {
    for (let i = 0; i < count; i++) {
      const v = normal.clone().multiplyScalar(2 + Math.random() * 3)
        .add(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4));
      this.spawnParticle(sparkGeo, color, point, v, 0.25 + Math.random() * 0.25);
    }
  }

  decal(point, normal) {
    const d = new THREE.Mesh(decalGeo, decalMat);
    d.position.copy(point).addScaledVector(normal, 0.01);
    d.lookAt(point.clone().add(normal));
    this.scene.add(d);
    this.decals.push(d);
    if (this.decals.length > 80) this.scene.remove(this.decals.shift());
  }

  tracer(from, to) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.transient.push({ obj: line, life: 0.05, max: 0.05, kind: 'tracer' });
  }

  explosion(pos, color, scale = 1) {
    for (let i = 0; i < 26 * scale; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 8);
      this.spawnParticle(Math.random() < 0.5 ? sparkGeo : debrisGeo, Math.random() < 0.6 ? color : 0xffb040, pos, v, 0.5 + Math.random() * 0.7);
    }
    const blast = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    blast.position.copy(pos);
    blast.scale.setScalar(0.2);
    this.scene.add(blast);
    this.transient.push({ obj: blast, life: 0.35, max: 0.35, kind: 'blast', size: 2.2 * scale });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0 || p.m.position.y < 0) {
        this.scene.remove(p.m);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.m.position.addScaledVector(p.vel, dt);
      p.m.rotation.x += dt * 8;
      p.m.scale.setScalar(p.life / p.max);
    }
    for (let i = this.transient.length - 1; i >= 0; i--) {
      const t = this.transient[i];
      t.life -= dt;
      const k = Math.max(0, t.life / t.max);
      if (t.kind === 'blast') {
        t.obj.scale.setScalar(t.size * (1 - k * k) + 0.2);
        t.obj.material.opacity = k * 0.9;
      } else {
        t.obj.material.opacity = k * 0.8;
      }
      if (t.life <= 0) {
        this.scene.remove(t.obj);
        t.obj.geometry !== blastGeo && t.obj.geometry.dispose();
        t.obj.material.dispose();
        this.transient.splice(i, 1);
      }
    }
  }

  clear() {
    for (const p of this.particles) this.scene.remove(p.m);
    for (const d of this.decals) this.scene.remove(d);
    for (const t of this.transient) this.scene.remove(t.obj);
    this.particles = []; this.decals = []; this.transient = [];
  }
}
