import { WEAPONS, WEAPON_ORDER } from './weapons.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), wave: $('wave'), remaining: $('remaining'), score: $('score'),
      healthFill: $('health-fill'), healthNum: $('health-num'),
      level: $('level'), xpFill: $('xp-fill'), xpNum: $('xp-num'),
      weaponName: $('weapon-name'), ammoCount: $('ammo-count'), ammoCur: $('ammo-cur'), ammoMax: $('ammo-max'), status: $('status-text'),
      hitmarker: $('hitmarker'), adsDot: $('ads-dot'), scope: $('scope'),
      damage: $('damage'), message: $('message'), crosshair: $('crosshair'),
      overlay: $('overlay'), title: $('title'), subtitle: $('subtitle'), stats: $('stats'), play: $('play'),
      mainMenuBtn: $('main-menu-btn'),
      weaponPick: $('weapon-pick'), weaponCards: $('weapon-cards'),
      levelup: $('levelup'), luLevel: $('lu-level'), cards: $('cards'),
      reroll: $('reroll'), rerollCount: $('reroll-count'), luPending: $('lu-pending'),
    };
    this.hitTime = 0;
    this.msgTimer = 0;
  }

  show(visible) { this.el.hud.classList.toggle('hidden', !visible); }

  hitMarker(kind) {
    const h = this.el.hitmarker;
    h.className = kind === 'normal' ? '' : kind;
    this.hitTime = kind === 'kill' ? 0.3 : 0.15;
  }

  message(text, seconds = 2) {
    this.el.message.textContent = text;
    this.el.message.classList.add('show');
    this.msgTimer = seconds;
  }

  // ---------- 무기 선택 ----------
  buildWeaponCards(onPick) {
    this.el.weaponCards.innerHTML = WEAPON_ORDER.map((id, i) => {
      const w = WEAPONS[id];
      const stats = Object.entries(w.ui).map(([label, v]) =>
        `<div class="stat"><span>${label}</span><div class="pips">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
      return `<div class="wcard" data-id="${id}"><div class="wname"><kbd>${i + 1}</kbd>${w.name}</div><div class="wdesc">${w.desc}</div>${stats}</div>`;
    }).join('');
    this.el.weaponCards.querySelectorAll('.wcard').forEach((c) => c.addEventListener('click', () => onPick(c.dataset.id)));
  }

  selectWeaponCard(id) {
    this.el.weaponCards.querySelectorAll('.wcard').forEach((c) => c.classList.toggle('selected', c.dataset.id === id));
  }

  // ---------- 메뉴 / 일시정지 / 게임오버 ----------
  overlay(mode, data = {}) {
    const e = this.el;
    if (!mode) { e.overlay.classList.add('hidden'); return; }
    e.overlay.classList.remove('hidden');
    e.weaponPick.classList.toggle('hidden', mode === 'paused');
    e.mainMenuBtn.classList.toggle('hidden', mode === 'menu');
    this.setMainMenuConfirm(false);
    if (mode === 'menu') {
      e.title.textContent = 'CORE BREAKER';
      e.subtitle.textContent = '몰려오는 전투 드론을 파괴하고 최대한 오래 살아남으세요.';
      e.play.textContent = '클릭해서 시작';
      e.stats.classList.add('hidden');
    } else if (mode === 'paused') {
      e.title.textContent = '일시정지';
      e.subtitle.textContent = '클릭하면 계속합니다.';
      e.play.textContent = '계속하기';
      e.stats.classList.add('hidden');
    } else if (mode === 'over') {
      e.title.textContent = 'GAME OVER';
      e.subtitle.textContent = '전투 불능 상태가 되었습니다.';
      e.play.textContent = '다시 시작';
      e.stats.classList.remove('hidden');
      e.stats.innerHTML =
        `도달 웨이브 <b>${data.wave}</b> · 레벨 <b>${data.level}</b> · 처치 <b>${data.kills}</b><br>` +
        `점수 <b>${data.score}</b> · 최고 점수 <b>${data.best}</b>`;
    }
  }

  /** '메인으로' 버튼을 확인 대기 상태로 전환 (일시정지 중 실수 방지) */
  setMainMenuConfirm(on) {
    const b = this.el.mainMenuBtn;
    b.classList.toggle('confirm', on);
    b.textContent = on ? '진행 상황이 사라집니다. 한 번 더 클릭' : '메인으로';
  }

  // ---------- 레벨업 카드 ----------
  showLevelUp(cards, prog) {
    const e = this.el;
    e.levelup.classList.remove('hidden');
    e.luLevel.textContent = `LV ${prog.level - prog.pending + 1}`;
    e.cards.innerHTML = cards.map((c, i) => `
      <div class="card ${c.rarity.id}">
        <div class="key">${i + 1}</div>
        <div class="rarity">${c.rarity.name}</div>
        <div class="icon">${c.icon}</div>
        <div class="name">${c.name}</div>
        <div class="desc">${c.desc}</div>
        <div class="preview">${c.preview}</div>
      </div>`).join('');
    e.rerollCount.textContent = prog.rerolls;
    e.reroll.classList.toggle('empty', prog.rerolls <= 0);
    e.luPending.textContent = prog.pending > 1 ? `레벨업 ${prog.pending - 1}회 더 대기 중` : '';
  }

  pickCard(index) {
    this.el.cards.querySelectorAll('.card').forEach((c, i) => c.classList.add(i === index ? 'picked' : 'dim'));
  }

  hideLevelUp() { this.el.levelup.classList.add('hidden'); }

  // ---------- 매 프레임 ----------
  update(dt, { player, weapon, wave, remaining, score, prog }) {
    const e = this.el;
    e.wave.textContent = wave;
    e.remaining.textContent = remaining;
    e.score.textContent = score;

    const hp = Math.ceil(player.health);
    e.healthNum.textContent = hp;
    e.healthFill.style.width = `${(player.health / player.maxHealth) * 100}%`;
    e.healthFill.classList.toggle('low', player.health <= player.maxHealth * 0.3);

    e.level.textContent = `LV ${prog.level}`;
    e.xpFill.style.width = `${(prog.xp / prog.next) * 100}%`;
    e.xpNum.textContent = `${Math.floor(prog.xp)} / ${prog.next}`;

    // 탄약 / 상태
    const d = weapon.def;
    e.weaponName.textContent = d.name;
    e.ammoCount.classList.toggle('hidden', !!d.melee);
    if (d.melee) {
      const ready = weapon.dashCd <= 0;
      e.status.classList.remove('hidden');
      e.status.classList.toggle('ready', ready);
      e.status.textContent = ready ? '돌진 준비 (우클릭)' : `돌진 ${weapon.dashCd.toFixed(1)}s`;
    } else {
      e.ammoCur.textContent = weapon.ammo;
      e.ammoMax.textContent = d.mag;
      e.ammoCur.classList.toggle('low', weapon.ammo <= Math.ceil(d.mag * 0.2));
      e.status.classList.remove('ready');
      e.status.classList.toggle('hidden', weapon.reloading <= 0);
      e.status.textContent = '재장전 중...';
    }

    // 조준선: 탄퍼짐에 따라 벌어지고, 정조준 시 레드닷/스코프로 전환
    const gap = 5 + (weapon.currentSpread(player) - 0.006) * 500;
    e.crosshair.style.setProperty('--gap', `${Math.min(60, Math.max(3, gap)).toFixed(1)}px`);
    e.crosshair.style.opacity = Math.max(0, 1 - weapon.aim * 2);
    const aimed = Math.max(0, (weapon.aim - 0.7) / 0.3);
    e.adsDot.style.opacity = d.scope ? 0 : aimed;
    e.scope.style.opacity = d.scope && weapon.aim > 0.85 ? 1 : 0;

    this.hitTime = Math.max(0, this.hitTime - dt);
    e.hitmarker.style.opacity = this.hitTime > 0 ? 1 : 0;

    const low = player.health <= player.maxHealth * 0.3;
    const lowHp = low ? 0.25 + Math.sin(performance.now() / 200) * 0.1 : 0;
    e.damage.style.opacity = Math.max(lowHp, player.hurtTime / 0.35);

    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) e.message.classList.remove('show');
    }
  }
}
