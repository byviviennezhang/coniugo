import { tenses } from './data.mjs';

export const levels = {
  a2: { label: 'A2', tenses: ['presente', 'passato', 'imperfetto'] },
  b1: { label: 'B1', tenses: ['presente', 'passato', 'imperfetto', 'futuro', 'condizionale', 'imperativo', 'trapassato', 'congiuntivo', 'anteriore'] },
  custom: { label: 'Custom' },
};
export const sameTenses = (a, b) => Array.isArray(a) && a.length === b.length && b.every(t => a.includes(t));
export const validTenses = a => Array.isArray(a) && a.length > 0 && new Set(a).size === a.length && a.every(t => Object.hasOwn(tenses, t));
export function levelForTenses(chosen, requested) {
  if (requested === 'custom') return 'custom';
  if (levels[requested]?.tenses && sameTenses(chosen, levels[requested].tenses)) return requested;
  if (requested) return 'custom';
  return ['a2', 'b1'].find(id => sameTenses(chosen, levels[id].tenses)) || 'custom';
}
export function settingsForLevel(settings, id) {
  if (!Object.hasOwn(levels, id)) throw new Error('Unknown level');
  const customTenses = settings.level === 'custom' ? [...settings.tenses]
    : validTenses(settings.customTenses) ? [...settings.customTenses] : [...levels.a2.tenses];
  return { ...settings, level: id, customTenses, tenses: [...(levels[id].tenses || customTenses)] };
}
