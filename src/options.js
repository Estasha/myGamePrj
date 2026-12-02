import { initAudio, sfx, getVolumes, setVolume, resetVolumes } from './audio.js';

// 옵션 화면. 새 설정 항목은 이 파일에 추가합니다.
const VOLUME_ROWS = [
  { key: 'master', label: '전체 볼륨', hint: '모든 소리', preview: () => sfx.shoot('rifle') },
  { key: 'weapon', label: '무기', hint: '사격 · 베기 · 재장전', preview: () => sfx.shoot('rifle') },
  { key: 'world', label: '적 · 환경', hint: '적 사격 · 폭발 · 피격', preview: () => sfx.explode() },
  { key: 'ui', label: '알림', hint: '경험치 · 레벨업 · 웨이브', preview: () => sfx.levelUp() },
];

const $ = (id) => document.getElementById(id);

export function setupOptions() {
  const panel = $('options');
  const mainPanel = $('main-panel');
  const rows = $('volume-rows');

  rows.innerHTML = VOLUME_ROWS.map((r) => `
    <div class="vol-row" data-key="${r.key}">
      <label for="vol-${r.key}">${r.label}<small>${r.hint}</small></label>
      <input id="vol-${r.key}" type="range" min="0" max="100" step="1" />
      <output></output>
    </div>`).join('');

  function render() {
    const v = getVolumes();
    for (const row of rows.querySelectorAll('.vol-row')) {
      const key = row.dataset.key;
      row.querySelector('input').value = v[key];
      row.querySelector('output').textContent = v[key] === 0 ? '음소거' : v[key];
      row.classList.toggle('muted', v[key] === 0);
    }
  }

  for (const r of VOLUME_ROWS) {
    const input = $(`vol-${r.key}`);
    input.addEventListener('input', () => {
      initAudio();
      setVolume(r.key, Number(input.value));
      render();
    });
    input.addEventListener('change', () => r.preview()); // 슬라이더를 놓으면 미리 듣기
  }

  $('opt-reset').addEventListener('click', () => { resetVolumes(); render(); });
  $('opt-back').addEventListener('click', close);
  $('options-btn').addEventListener('click', open);
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && isOpen()) close();
  });

  function open() {
    initAudio();
    render();
    mainPanel.classList.add('hidden');
    panel.classList.remove('hidden');
  }
  function close() {
    panel.classList.add('hidden');
    mainPanel.classList.remove('hidden');
  }
  function isOpen() { return !panel.classList.contains('hidden'); }

  render();
  return { open, close, isOpen };
}
