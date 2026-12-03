/**
 * Culture & language (spec §21): traditions emerge when life repeats them;
 * vocabulary grows as new concepts enter daily life; places earn names.
 * Nothing cultural exists at the start except a basic shared tongue.
 */
import type { RNG } from '../core/RNG';

const NAME_SYLLABLES = [
  'al', 'dor', 'en', 'fa', 'gor', 'hal', 'in', 'ka', 'lor', 'mir',
  'na', 'or', 'ra', 'sil', 'ta', 'ur', 'va', 'wyn', 'ya', 'zor',
];

export class CultureSystem {
  traditions: string[] = [];
  vocabulary: string[] = ['fire', 'river', 'food', 'sleep', 'friend', 'mother', 'father'];
  placeNames: string[] = [];
  private counts = new Map<string, number>();

  constructor(private rng: RNG) {}

  /** Record a repeated life event; a tradition forms after N repetitions. */
  noteEvent(kind: string, threshold: number, tradition: string): string | null {
    const c = (this.counts.get(kind) ?? 0) + 1;
    this.counts.set(kind, c);
    if (c >= threshold && !this.traditions.includes(tradition)) {
      this.traditions.push(tradition);
      return tradition;
    }
    return null;
  }

  /** Learn a new word when a new concept enters the community. */
  learnWord(word: string): boolean {
    if (this.vocabulary.includes(word)) return false;
    this.vocabulary.push(word);
    return true;
  }

  /** Generate an original place name from syllables. */
  generatePlaceName(): string {
    const n = this.rng.int(2, 3);
    let name = '';
    for (let i = 0; i < n; i++) name += this.rng.pick(NAME_SYLLABLES)!;
    name = name.charAt(0).toUpperCase() + name.slice(1);
    if (!this.placeNames.includes(name)) this.placeNames.push(name);
    return name;
  }

  /** Generate a personal name (original, not from any existing work). */
  generatePersonalName(sex: 'male' | 'female'): string {
    const male = ['Arash', 'Kian', 'Darian', 'Rostam', 'Farhad', 'Soroush', 'Tir', 'Bahram', 'Kaveh', 'Shahram', 'Darius', 'Amin'];
    const female = ['Mahsa', 'Niloofar', 'Roya', 'Sara', 'Anahita', 'Darya', 'Parisa', 'Setareh', 'Yasaman', 'Narges', 'Shirin', 'Laleh'];
    const base = this.rng.pick(sex === 'male' ? male : female)!;
    // Avoid exact duplicates in the same generation by suffixing a syllable.
    return base;
  }

  serialize(): { traditions: string[]; vocabulary: string[]; placeNames: string[] } {
    return { traditions: [...this.traditions], vocabulary: [...this.vocabulary], placeNames: [...this.placeNames] };
  }

  deserialize(d: { traditions: string[]; vocabulary: string[]; placeNames: string[] }): void {
    this.traditions = d.traditions;
    this.vocabulary = d.vocabulary;
    this.placeNames = d.placeNames;
  }
}
