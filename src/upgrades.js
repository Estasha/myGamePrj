// 레벨업 카드 보상 정의. 새 보상은 UPGRADES 배열에 항목을 추가하면 됩니다.

export const RARITIES = [
  { id: 'common', name: '일반', mult: 1.0, weight: 70 },
  { id: 'rare',   name: '희귀', mult: 1.6, weight: 24 },
  { id: 'epic',   name: '영웅', mult: 2.5, weight: 6 },
];

const pct = (v) => `${Math.round(v * 100)}%`;
const armorReduction = (armor) => armor / (armor + 60); // 방어력 → 받는 피해 감소율

export { armorReduction };

export const UPGRADES = [
  {
    id: 'health', icon: '♥', name: () => '체력 증가',
    value: (m) => Math.round(20 * m),
    desc: (v) => `최대 체력 +${v} (즉시 ${v} 회복)`,
    preview: (p, v) => `${p.maxHealth} → ${p.maxHealth + v}`,
    apply: (p, v) => { p.maxHealth += v; p.heal(v); },
  },
  {
    id: 'damage', icon: '⚔', name: () => '공격력 증가',
    value: (m) => Math.round(12 * m) / 100,
    desc: (v) => `모든 무기 피해 +${pct(v)}`,
    preview: (p, v) => `+${pct(p.stats.damageMult - 1)} → +${pct(p.stats.damageMult - 1 + v)}`,
    apply: (p, v) => { p.stats.damageMult += v; },
  },
  {
    id: 'speed', icon: '»', name: () => '이동속도 증가',
    value: (m) => Math.round(8 * m) / 100,
    desc: (v) => `이동속도 +${pct(v)}`,
    preview: (p, v) => `+${pct(p.stats.speedMult - 1)} → +${pct(p.stats.speedMult - 1 + v)}`,
    apply: (p, v) => { p.stats.speedMult += v; },
  },
  {
    id: 'jump', icon: '⤒', name: () => '점프력 증가',
    value: (m) => Math.round(12 * m) / 100,
    desc: (v) => `점프력 +${pct(v)}`,
    preview: (p, v) => `+${pct(p.stats.jumpMult - 1)} → +${pct(p.stats.jumpMult - 1 + v)}`,
    apply: (p, v) => { p.stats.jumpMult += v; },
  },
  {
    id: 'armor', icon: '⛨', name: () => '방어력 증가',
    value: (m) => Math.round(10 * m),
    desc: (v) => `방어력 +${v}`,
    preview: (p, v) => `받는 피해 -${pct(armorReduction(p.stats.armor))} → -${pct(armorReduction(p.stats.armor + v))}`,
    apply: (p, v) => { p.stats.armor += v; },
  },
  {
    id: 'lifesteal', icon: '✚', name: (p) => (p.stats.lifesteal > 0 ? '흡혈 강화' : '흡혈 능력 획득'),
    value: (m) => Math.round(4 * m) / 100,
    desc: (v) => `입힌 피해의 ${pct(v)}만큼 체력 회복`,
    preview: (p, v) => `${pct(p.stats.lifesteal)} → ${pct(p.stats.lifesteal + v)}`,
    apply: (p, v) => { p.stats.lifesteal += v; },
  },
];

function rollRarity() {
  const total = RARITIES.reduce((s, r) => s + r.weight, 0);
  let x = Math.random() * total;
  for (const r of RARITIES) { if ((x -= r.weight) < 0) return r; }
  return RARITIES[0];
}

/** 서로 다른 보상 3장을 뽑아 카드 데이터로 반환 */
export function rollCards(player, count = 3) {
  const pool = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, count);
  return pool.map((u) => {
    const rarity = rollRarity();
    const value = u.value(rarity.mult);
    return {
      upgrade: u, rarity, value,
      icon: u.icon,
      name: u.name(player),
      desc: u.desc(value),
      preview: u.preview(player, value),
    };
  });
}

export function applyCard(card, player) {
  card.upgrade.apply(player, card.value);
}
