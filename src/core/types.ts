/**
 * Core data model (spec §34). Every field has a defined meaning and range.
 * Values 0..100 are percentages unless stated otherwise.
 */
import type { RNG } from './RNG';

export type BiologicalSex = 'male' | 'female';
export type LifeStage =
  | 'infant' | 'toddler' | 'child' | 'adolescent'
  | 'adult' | 'elder';

export type Activity =
  | 'idle' | 'walking' | 'gathering' | 'eating' | 'drinking' | 'sleeping'
  | 'working' | 'building' | 'farming' | 'socializing' | 'caring'
  | 'exploring' | 'hunting' | 'resting' | 'playing' | 'learning'
  | 'migrating' | 'dead';

export interface Vec2 {
  x: number;
  z: number;
}

/* ---------------- Genetics ---------------- */

export interface Genotype {
  /** Allele pair for eye colour (0..5 index into EYE_COLORS). */
  eyeAlleles: [number, number];
  /** Allele pair for hair colour (0..5 index into HAIR_COLORS). */
  hairAlleles: [number, number];
  /** Polygenic skin tone 0..1 (0 = pale, 1 = deep). */
  skinTone: number;
  /** Polygenic adult height potential in cm. */
  heightPotentialCm: number;
  /** Polygenic build 0..1 (0 = slight, 1 = broad). */
  build: number;
  /** Polygenic constitutional vigour 0..1 (health tendency). */
  vigour: number;
}

export interface Phenotype {
  eyeColor: string;
  hairColor: string;
  skinTone: number; // 0..1
  adultHeightCm: number;
  build: number; // 0..1
}

/* ---------------- Psychology ---------------- */

export interface Personality {
  openness: number; // Big Five, 0..1
  conscientiousness: number;
  extraversion: number;
  agreeableness: number;
  neuroticism: number;
  riskTaking: number; // behavioural traits, 0..1
  curiosity: number;
  patience: number;
  perseverance: number;
  empathy: number;
  independence: number;
  competitiveness: number;
  trustworthiness: number;
  adaptability: number;
  cooperativeness: number;
  threatSensitivity: number;
}

export interface Emotions {
  happiness: number; // 0..100
  sadness: number;
  fear: number;
  anger: number;
  anxiety: number;
  affection: number;
  trust: number;
  belonging: number;
  loneliness: number;
  jealousy: number;
  contentment: number;
}

export interface Goal {
  id: string;
  kind: 'short' | 'long';
  text: string;
  /** Action type that serves this goal. */
  action: string;
  priority: number; // 0..1
  createdDay: number;
  satisfied?: boolean;
}

/* ---------------- Memory & knowledge ---------------- */

export type MemoryKind =
  | 'episodic' | 'social' | 'family' | 'emotional' | 'semantic' | 'procedural';

export interface Memory {
  id: string;
  kind: MemoryKind;
  summary: string;
  importance: number; // 0..1
  day: number;
  relatedIds: string[];
  /** 0..1 — how sure the character is this is true (rumours are low). */
  confidence: number;
}

export interface KnowledgeEntry {
  topic: string; // e.g. 'foraging', 'farming', 'river_location'
  level: number; // 0..100
  source: 'experience' | 'taught' | 'observed' | 'told';
  day: number;
}

/* ---------------- Social ---------------- */

export interface Relationship {
  otherId: string;
  /** -100..100 */
  affinity: number;
  /** 0..100 */
  trust: number;
  /** 0..100 — how well they know each other */
  familiarity: number;
  /** 0..100 — unresolved tension */
  tension: number;
  interactions: number;
  lastInteractionDay: number;
  /** 'stranger' | 'acquaintance' | 'friend' | 'partner' | 'rival' | 'family' */
  bond: string;
}

/* ---------------- Human ---------------- */

export interface Pregnancy {
  partnerId: string;
  conceptionDay: number;
  dueDay: number;
  trimester: 1 | 2 | 3;
}

export interface Human {
  id: string;
  name: string;
  sex: BiologicalSex;
  birthDay: number; // absolute sim days (negative for founders)
  deathDay?: number;
  causeOfDeath?: string;
  generation: number;
  alive: boolean;

  genotype: Genotype;
  phenotype: Phenotype;

  // Biology (0..100 unless noted)
  heightCm: number;
  weightKg: number;
  health: number;
  nutrition: number;
  hydration: number;
  energy: number;
  immune: number;
  sick: boolean;
  sickUntilDay?: number;
  sickName?: string;
  pregnant?: Pregnancy;
  /** True while this human is a dependent child needing care. */
  needsCare: boolean;

  personality: Personality;
  emotions: Emotions;
  goals: Goal[];

  motherId?: string;
  fatherId?: string;
  childrenIds: string[];
  partnerId?: string;
  familyId?: string;

  relationships: Record<string, Relationship>;
  memories: Memory[];
  knowledge: KnowledgeEntry[];
  /** Skill levels 0..100 keyed by skill name. */
  skills: Record<string, number>;

  position: Vec2;
  heading: number; // radians
  activity: Activity;
  /** What the human is currently doing, in world-rule terms. */
  currentAction?: Action;
  locationId: string;
  occupation?: string;
  /** Days since last AI (Coarena) consultation. */
  lastAiDay: number;
  /** Simulation LOD tier: 0 = full, 1 = reduced, 2 = background. */
  lodTier: number;
  /** Visual seed for the renderer (hair style, face variant...). */
  visualSeed: number;
}

/** A proposed action. The AI may only *propose*; the world validates. */
export interface Action {
  type: string;
  targetId?: string;
  targetPos?: Vec2;
  /** Sim days the action takes. */
  durationDays: number;
  /** Sim days already spent on it. */
  elapsedDays: number;
  reason?: string;
}

/* ---------------- World ---------------- */

export interface Building {
  id: string;
  kind: 'shelter' | 'hut' | 'storage' | 'farm' | 'firepit' | 'well';
  position: Vec2;
  /** 0..1 construction progress. */
  progress: number;
  complete: boolean;
  durability: number; // 0..100
  builtDay?: number;
  /** For farms: crop state. */
  crop?: {
    planted: boolean;
    growth: number; // 0..1
    ready: boolean;
  };
}

export interface Settlement {
  id: string;
  name: string;
  kind: 'camp' | 'village' | 'town';
  position: Vec2;
  buildings: Building[];
  /** Shared stockpile. */
  food: number;
  wood: number;
  stone: number;
  seeds: number;
  foundedDay: number;
  leaderId?: string;
  traditions: string[];
  vocabulary: string[];
}

export interface ResourcePatch {
  id: string;
  kind: 'berries' | 'trees' | 'stone' | 'water' | 'game';
  position: Vec2;
  /** 0..1 current yield. */
  amount: number;
  regrowRate: number; // per sim day
}

export interface WorldEvent {
  id: string;
  day: number;
  year: number;
  category: 'birth' | 'death' | 'social' | 'civilization' | 'nature' | 'milestone' | 'ai';
  title: string;
  description: string;
  actorIds: string[];
  locationId?: string;
  importance: number; // 0..1
  milestone?: string;
}

export interface WorldState {
  version: number;
  seed: number;
  rngState: number;
  clockDays: number;
  humans: Human[];
  chronicle: WorldEvent[];
  settlement: Settlement;
  patches: ResourcePatch[];
  scheduler: import('./EventScheduler').ScheduledEvent[];
  counters: {
    births: number;
    deaths: number;
    nextHumanId: number;
    nextEventId: number;
    nextMemoryId: number;
  };
  culture: {
    traditions: string[];
    vocabulary: string[];
    placeNames: string[];
  };
  savedAtRealMs: number;
}

export interface AISettings {
  enabled: boolean;
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string; // memory only by default — never logged
  persistKey: boolean;
  temperature: number;
  maxRequestsPerMinute: number;
  aiFrequency: number; // 0..1 — how often important decisions consult AI
  contextLimit: number; // max memories included in a prompt
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  enabled: false,
  provider: 'Coarena',
  baseUrl: 'https://coarena.ai/api/v1',
  model: 'gpt-6-luna',
  apiKey: '',
  persistKey: false,
  temperature: 0.7,
  maxRequestsPerMinute: 6,
  aiFrequency: 0.5,
  contextLimit: 8,
};

export type { RNG };
