import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_SPOTS,
  MAX_LABEL_LENGTH,
  MAX_SPOTS,
  STORAGE_KEY,
  addSpot,
  emojiFor,
  loadSpots,
  normalizeLabel,
  pickRandom,
  removeSpot,
  sanitizeSpots,
  saveSpots,
} from '../src/store.js';

/** localStorage のふるまいを模した最小限のスタブ。 */
function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    dump: () => Object.fromEntries(data),
  };
}

describe('normalizeLabel', () => {
  it('前後の空白を落とす', () => {
    assert.equal(normalizeLabel('  公園  '), '公園');
  });

  it('連続する空白をひとつに畳む', () => {
    assert.equal(normalizeLabel('海辺の   カフェ'), '海辺の カフェ');
  });

  it('上限を超える入力は切り詰める', () => {
    const label = normalizeLabel('あ'.repeat(50));
    assert.equal(label.length, MAX_LABEL_LENGTH);
  });

  it('文字列以外は空文字にする', () => {
    assert.equal(normalizeLabel(null), '');
    assert.equal(normalizeLabel(42), '');
  });
});

describe('addSpot', () => {
  it('候補を末尾に追加し、元の配列は変えない', () => {
    const spots = ['公園'];
    const result = addSpot(spots, 'カフェ');
    assert.deepEqual(result, { ok: true, spots: ['公園', 'カフェ'] });
    assert.deepEqual(spots, ['公園'], '元の配列は不変であること');
  });

  it('空入力を拒否する', () => {
    const result = addSpot([], '   ');
    assert.equal(result.ok, false);
    assert.match(result.error, /入力/);
  });

  it('重複を拒否する', () => {
    const result = addSpot(['カフェ'], ' カフェ ');
    assert.equal(result.ok, false);
    assert.match(result.error, /カフェ/);
  });

  it('上限に達したら拒否する', () => {
    const full = Array.from({ length: MAX_SPOTS }, (_, i) => `場所${i}`);
    const result = addSpot(full, '新しい場所');
    assert.equal(result.ok, false);
    assert.match(result.error, new RegExp(String(MAX_SPOTS)));
  });
});

describe('removeSpot', () => {
  it('指定位置を取り除く', () => {
    assert.deepEqual(removeSpot(['a', 'b', 'c'], 1), ['a', 'c']);
  });

  it('範囲外の添字では何も変えない', () => {
    assert.deepEqual(removeSpot(['a'], 5), ['a']);
    assert.deepEqual(removeSpot(['a'], -1), ['a']);
    assert.deepEqual(removeSpot(['a'], 1.5), ['a']);
  });
});

describe('pickRandom', () => {
  it('候補が空なら null', () => {
    assert.equal(pickRandom([]), null);
    assert.equal(pickRandom(null), null);
  });

  it('乱数値に対応する候補を返す', () => {
    const spots = ['a', 'b', 'c'];
    assert.equal(pickRandom(spots, { random: () => 0 }), 'a');
    assert.equal(pickRandom(spots, { random: () => 0.5 }), 'b');
    assert.equal(pickRandom(spots, { random: () => 0.99 }), 'c');
  });

  it('random が 1 を返しても範囲外にならない', () => {
    assert.equal(pickRandom(['a', 'b'], { random: () => 1 }), 'b');
  });

  it('直前の結果を避ける', () => {
    const spots = ['a', 'b', 'c'];
    for (let i = 0; i < 200; i += 1) {
      assert.notEqual(pickRandom(spots, { exclude: 'b' }), 'b');
    }
  });

  it('候補が1件だけなら直前と同じでも返す', () => {
    assert.equal(pickRandom(['a'], { exclude: 'a' }), 'a');
  });

  it('すべての候補が出る可能性がある', () => {
    const spots = ['a', 'b', 'c', 'd'];
    const seen = new Set();
    for (let i = 0; i < 500; i += 1) seen.add(pickRandom(spots));
    assert.deepEqual([...seen].sort(), spots);
  });
});

describe('sanitizeSpots', () => {
  it('不正な値・重複・空白を落とす', () => {
    assert.deepEqual(sanitizeSpots(['公園', '公園', '', null, 3, ' カフェ ']), ['公園', 'カフェ']);
  });

  it('上限を超えた分は切り捨てる', () => {
    const many = Array.from({ length: MAX_SPOTS + 10 }, (_, i) => `場所${i}`);
    assert.equal(sanitizeSpots(many).length, MAX_SPOTS);
  });
});

describe('loadSpots / saveSpots', () => {
  it('未保存なら既定の候補を返す', () => {
    assert.deepEqual(loadSpots(createStorage()), DEFAULT_SPOTS);
  });

  it('保存した候補を読み戻せる', () => {
    const storage = createStorage();
    saveSpots(storage, ['温泉', 'ラーメン']);
    assert.deepEqual(loadSpots(storage), ['温泉', 'ラーメン']);
  });

  it('空配列を保存したら空配列のまま読み戻す', () => {
    const storage = createStorage();
    saveSpots(storage, []);
    assert.deepEqual(loadSpots(storage), []);
  });

  it('壊れた JSON なら既定の候補にフォールバックする', () => {
    assert.deepEqual(loadSpots(createStorage({ [STORAGE_KEY]: '{壊れている' })), DEFAULT_SPOTS);
  });

  it('配列でない値なら既定の候補にフォールバックする', () => {
    assert.deepEqual(loadSpots(createStorage({ [STORAGE_KEY]: '{"a":1}' })), DEFAULT_SPOTS);
  });

  it('storage が使えなくても例外を投げない', () => {
    const broken = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
    };
    assert.deepEqual(loadSpots(broken), DEFAULT_SPOTS);
    assert.equal(saveSpots(broken, ['公園']), false);
    assert.deepEqual(loadSpots(null), DEFAULT_SPOTS);
  });
});

describe('emojiFor', () => {
  it('キーワードに応じた絵文字を返す', () => {
    assert.equal(emojiFor('公園'), '🌳');
    assert.equal(emojiFor('近所のカフェ'), '☕');
    assert.equal(emojiFor('水族館'), '🐬');
  });

  it('該当しなければサイコロを返す', () => {
    assert.equal(emojiFor('どこか'), '🎲');
  });
});
