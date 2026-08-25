/**
 * おでかけ先候補の状態を扱う純粋ロジック。
 * DOM にも localStorage の実体にも依存しないので、Node からそのままテストできる。
 */

export const STORAGE_KEY = 'today-where-to-go/spots/v1';

export const DEFAULT_SPOTS = [
  '公園',
  '動物園',
  '水族館',
  'ショッピング',
  'カフェ',
  '映画館',
  '図書館',
  '温泉',
];

export const MAX_SPOTS = 50;
export const MAX_LABEL_LENGTH = 20;

/** 前後の空白を落とし、連続する空白をひとつに畳んで、長すぎる入力は切り詰める。 */
export function normalizeLabel(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
}

/**
 * 候補を追加する。元の配列は書き換えず、常に新しい配列を返す。
 * @returns {{ ok: true, spots: string[] } | { ok: false, error: string }}
 */
export function addSpot(spots, raw) {
  const label = normalizeLabel(raw);
  if (!label) return { ok: false, error: '行き先を入力してください' };
  if (spots.includes(label)) return { ok: false, error: `「${label}」はもう候補にあります` };
  if (spots.length >= MAX_SPOTS) return { ok: false, error: `候補は${MAX_SPOTS}件までです` };
  return { ok: true, spots: [...spots, label] };
}

/** 指定位置の候補を取り除く。範囲外なら何もしない。 */
export function removeSpot(spots, index) {
  if (!Number.isInteger(index) || index < 0 || index >= spots.length) return spots;
  return spots.filter((_, i) => i !== index);
}

/**
 * 候補からランダムにひとつ選ぶ。
 * 候補が2件以上あるときは exclude と同じものを避け、2連続で同じ結果が出ないようにする。
 * @returns {string | null} 候補が空なら null
 */
export function pickRandom(spots, { random = Math.random, exclude = null } = {}) {
  if (!Array.isArray(spots) || spots.length === 0) return null;
  const pool = spots.length > 1 ? spots.filter((s) => s !== exclude) : spots;
  const candidates = pool.length > 0 ? pool : spots;
  const index = Math.floor(random() * candidates.length);
  // random() が 1 を返す実装に備えて添字を丸める
  return candidates[Math.min(index, candidates.length - 1)];
}

/** 保存された候補を読み出す。未保存なら既定の候補、壊れていても既定の候補にフォールバックする。 */
export function loadSpots(storage) {
  let raw = null;
  try {
    raw = storage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return [...DEFAULT_SPOTS];
  }
  if (raw === null) return [...DEFAULT_SPOTS];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_SPOTS];
    return sanitizeSpots(parsed);
  } catch {
    return [...DEFAULT_SPOTS];
  }
}

/** 保存する。プライベートモード等で書き込めなくても落とさない。 */
export function saveSpots(storage, spots) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(spots));
    return true;
  } catch {
    return false;
  }
}

/** 配列内の不正な値・重複・上限超過を落として正規化する。 */
export function sanitizeSpots(list) {
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const label = normalizeLabel(item);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    result.push(label);
    if (result.length >= MAX_SPOTS) break;
  }
  return result;
}

const EMOJI_RULES = [
  [/公園|広場|散歩/, '🌳'],
  [/動物園|動物/, '🦒'],
  [/水族館|海|ビーチ|プール/, '🐬'],
  [/ショッピング|買い物|モール|デパート/, '🛍️'],
  [/カフェ|喫茶|コーヒー/, '☕'],
  [/映画/, '🎬'],
  [/図書館|本屋|書店/, '📚'],
  [/温泉|銭湯|サウナ/, '♨️'],
  [/山|ハイキング|登山/, '⛰️'],
  [/遊園地|テーマパーク/, '🎡'],
  [/博物館|美術館|ミュージアム/, '🏛️'],
  [/ラーメン|焼肉|寿司|ご飯|ごはん|レストラン|食/, '🍽️'],
  [/カラオケ/, '🎤'],
  [/神社|寺|城/, '⛩️'],
  [/家|自宅|おうち/, '🏠'],
];

/** 候補名からそれらしい絵文字を選ぶ。該当しなければサイコロ。 */
export function emojiFor(label) {
  const text = normalizeLabel(label);
  for (const [pattern, emoji] of EMOJI_RULES) {
    if (pattern.test(text)) return emoji;
  }
  return '🎲';
}
