// En JavaScript pour servir aussi à scripts/common-words.mjs.
import { stemmer } from '@orama/stemmers/french';

/**
 * Sans casse ni accents.
 * @param {string} text
 * @returns {string}
 */
export const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]+/g, '').toLowerCase();

/**
 * Racine d'un mot : « facture », « factures », « facturer » et « facturation » ont la même.
 * @param {string} word
 * @returns {string}
 */
export function stem(word) {
  const lower = word.normalize('NFC').toLowerCase();
  const single = lower.length > 3 ? lower.replace(/[sx]$/, '') : lower;
  // Ce que Snowball laisse de côté : planter et plantation, arroser et arrosage. La
  // longueur minimale protège « station » ou « village ».
  const short = single.replace(/^(.{4,})ation$/, '$1').replace(/^(?!avant)(.{5,})age$/, '$1');
  if (short !== single) return fold(short);
  // Il confond aussi « loyer » avec « loi ».
  return fold(single.endsWith('yer') ? single.slice(0, -2) : stemmer(single));
}
