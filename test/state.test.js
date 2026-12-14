import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  defaultState,
  loadState,
  migrate,
  normalizeQuickCarbs,
  saveState
} from '../src/state.js';

const memoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get size() {
      return map.size;
    }
  };
};

test('loadState returns defaults on empty storage', () => {
  const s = loadState(memoryStorage());
  assert.equal(s.settings.targetBg, 5.5);
  assert.equal(s.settings.slots.length, 4);
  assert.equal(s.history.length, 0);
});

test('loadState survives corrupt JSON', () => {
  const s = loadState(memoryStorage({ [STORAGE_KEY]: '{not json' }));
  assert.equal(s.settings.targetBg, 5.5);
});

test('loadState migrates the v3 key and keeps history', () => {
  const legacy = {
    settings: { targetBg: 6, dia: 5, slots: [] },
    history: [{ id: 'a', timestamp: Date.now(), units: 3 }],
    quickFoods: [{ label: 'Toast', carbs: 20 }]
  };
  const s = loadState(memoryStorage({ glycobalance_state_v3: JSON.stringify(legacy) }));
  assert.equal(s.settings.targetBg, 6);
  assert.equal(s.settings.dia, 5);
  assert.equal(s.history.length, 1);
  assert.equal(s.quickCarbs[0].label, 'Toast');
});

test('migrate converts v2 timeSlots + icr maps', () => {
  const s = migrate({
    settings: {
      timeSlots: { breakfast: { start: '06:00', end: '10:00' } },
      icr: { breakfast: 9, dinner: 11, tea: 10, supper: 14 },
      isf: 3
    }
  });
  assert.equal(s.settings.slots.length, 4);
  assert.equal(s.settings.slots[0].icr, 9);
  assert.equal(s.settings.slots[3].icr, 14);
  assert.equal(s.settings.slots[0].isf, 3);
});

test('migrate drops malformed history rows instead of crashing', () => {
  const s = migrate({ history: [{ units: 'x' }, { units: 2, timestamp: Date.now() }, null] });
  assert.equal(s.history.length, 1);
});

test('normalizeQuickCarbs accepts numbers, objects and junk', () => {
  assert.equal(normalizeQuickCarbs([15, 30]).length, 2);
  assert.equal(normalizeQuickCarbs([15, 30])[0].label, 'Preset 1');
  assert.equal(normalizeQuickCarbs([{ carbs: 0 }]).length, 5, 'falls back to defaults');
  assert.equal(normalizeQuickCarbs(null).length, 5);
  assert.equal(normalizeQuickCarbs([{ grams: 25 }])[0].carbs, 25);
});

test('saveState reports failure instead of throwing', () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {}
  };
  assert.equal(saveState(defaultState(), broken), false);
  assert.equal(saveState(defaultState(), memoryStorage()), true);
});
