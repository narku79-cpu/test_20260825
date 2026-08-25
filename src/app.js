import {
  DEFAULT_SPOTS,
  addSpot,
  emojiFor,
  loadSpots,
  pickRandom,
  removeSpot,
  saveSpots,
} from './store.js';

const el = {
  result: document.getElementById('result'),
  resultEmoji: document.getElementById('resultEmoji'),
  resultLabel: document.getElementById('resultLabel'),
  resultCaption: document.getElementById('resultCaption'),
  spotList: document.getElementById('spotList'),
  spotCount: document.getElementById('spotCount'),
  emptyState: document.getElementById('emptyState'),
  addForm: document.getElementById('addForm'),
  spotInput: document.getElementById('spotInput'),
  addBtn: document.getElementById('addBtn'),
  formError: document.getElementById('formError'),
  resetBtn: document.getElementById('resetBtn'),
  decideBtn: document.getElementById('decideBtn'),
};

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null; // プライベートモード等で参照できない場合
  }
})();

const state = {
  spots: loadSpots(storage),
  lastResult: null,
  justAdded: null,
  spinning: false,
};

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ===== 描画 ===== */

function renderSpots() {
  el.spotList.replaceChildren();

  for (const [index, label] of state.spots.entries()) {
    const li = document.createElement('li');
    li.className = 'spot';
    li.dataset.label = label;
    if (label === state.lastResult) li.classList.add('spot--highlight');
    if (label === state.justAdded) li.classList.add('spot--new');

    const text = document.createElement('span');
    text.className = 'spot__text';
    text.textContent = `${emojiFor(label)} ${label}`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'spot__remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `${label} を削除`);
    remove.addEventListener('click', () => handleRemove(index));

    li.append(text, remove);
    el.spotList.append(li);
  }

  state.justAdded = null;
  el.spotCount.textContent = String(state.spots.length);
  el.emptyState.hidden = state.spots.length > 0;
  el.decideBtn.disabled = state.spinning || state.spots.length === 0;

  if (state.spots.length === 0 && !state.spinning) {
    setResult('empty', '🤔', '候補を追加してね', '');
  }
}

function setResult(stateName, emoji, label, caption) {
  el.result.dataset.state = stateName;
  el.resultEmoji.textContent = emoji;
  el.resultLabel.textContent = label;
  if (caption !== undefined) el.resultCaption.textContent = caption;
}

function showError(message) {
  el.formError.textContent = message;
  if (message) {
    window.clearTimeout(showError.timer);
    showError.timer = window.setTimeout(() => {
      el.formError.textContent = '';
    }, 2600);
  }
}

/* ===== 永続化 ===== */

function commit(spots) {
  state.spots = spots;
  saveSpots(storage, spots);
  renderSpots();
}

/* ===== 操作 ===== */

function handleAdd(event) {
  event.preventDefault();
  if (state.spinning) return;

  const result = addSpot(state.spots, el.spotInput.value);
  if (!result.ok) {
    showError(result.error);
    return;
  }

  state.justAdded = result.spots.at(-1);
  commit(result.spots);
  el.spotInput.value = '';
  showError('');
  el.spotInput.focus();
}

function handleRemove(index) {
  if (state.spinning) return;
  const removed = state.spots[index];
  if (removed === state.lastResult) state.lastResult = null;
  commit(removeSpot(state.spots, index));
}

function handleReset() {
  if (state.spinning) return;
  state.lastResult = null;
  commit([...DEFAULT_SPOTS]);
  setResult('idle', '🎲', 'ボタンを押してね', '');
  showError('');
}

/**
 * ルーレット演出。だんだん減速しながら候補を切り替え、最後に結果を確定する。
 * 抽選そのものは pickRandom が担当し、ここは見せ方だけを扱う。
 */
function handleDecide() {
  if (state.spinning || state.spots.length === 0) return;

  const winner = pickRandom(state.spots, { exclude: state.lastResult });
  if (winner === null) return;

  state.spinning = true;
  el.decideBtn.disabled = true;
  el.resetBtn.disabled = true;
  el.addBtn.disabled = true;
  setResult('spinning', '🎰', state.spots[0], '選んでいます…');

  const finish = () => {
    state.spinning = false;
    state.lastResult = winner;
    el.decideBtn.disabled = false;
    el.resetBtn.disabled = false;
    el.addBtn.disabled = false;
    setResult('done', emojiFor(winner), winner, '今日はここ！');
    renderSpots();
    if (navigator.vibrate) navigator.vibrate(18);
  };

  if (prefersReducedMotion || state.spots.length === 1) {
    window.setTimeout(finish, 220);
    return;
  }

  let cursor = 0;
  let delay = 55;
  const step = () => {
    cursor = (cursor + 1) % state.spots.length;
    const label = state.spots[cursor];
    el.resultLabel.textContent = label;
    el.resultEmoji.textContent = emojiFor(label);

    delay *= 1.15;
    if (delay > 260) {
      window.setTimeout(finish, 180);
      return;
    }
    window.setTimeout(step, delay);
  };
  window.setTimeout(step, delay);
}

/* ===== 起動 ===== */

el.addForm.addEventListener('submit', handleAdd);
el.resetBtn.addEventListener('click', handleReset);
el.decideBtn.addEventListener('click', handleDecide);

renderSpots();
if (state.spots.length > 0) setResult('idle', '🎲', 'ボタンを押してね', '');
