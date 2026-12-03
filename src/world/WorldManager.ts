/**
 * WorldManager — owns all world state and coordinates every system on the
 * single WorldClock (spec §2.2, §33). Nothing here is a stub: every system
 * is real, rule-based and testable.
 */
import { RNG } from '../core/RNG';
import { WorldClock, DAYS_PER_YEAR } from '../core/WorldClock';
import { EventScheduler } from '../core/EventScheduler';
import { EventBus } from '../core/EventBus';
import type { Action, Human, WorldEvent } from '../core/types';
import { Terrain } from './Terrain';
import { ClimateSystem } from './ClimateSystem';
import { Ecosystem } from './Ecosystem';
import { BiologySystem } from '../humans/BiologySystem';
import { ReproductionSystem, PREGNANCY_DAYS } from '../humans/ReproductionSystem';
import { randomGenotype, phenotypeFromGenotype } from '../humans/GeneticsSystem';
import { randomPersonality, driftPersonality } from '../psychology/PersonalitySystem';
import { baselineEmotions, tickEmotions, applyEmotion } from '../psychology/EmotionSystem';
import { DecisionSystem, type DecisionContext } from '../psychology/DecisionSystem';
import { generateLifeGoals, satisfyGoals, addGoal } from '../psychology/GoalSystem';
import { SocialSystem, type SocialEvent } from '../social/SocialSystem';
import { DialogueSystem, type DialogueLine } from '../social/DialogueSystem';
import { MemoryManager } from '../memory/MemoryManager';
import { FamilySystem } from '../family/FamilySystem';
import { SettlementSystem } from '../civilization/SettlementSystem';
import { AgricultureSystem } from '../civilization/AgricultureSystem';
import { CultureSystem } from '../civilization/CultureSystem';
import { KnowledgeSystem } from '../civilization/KnowledgeSystem';
import { WorldChronicle } from '../history/WorldChronicle';
import { ageYears, lifeStage, isAdult, isDependent, growthHeightCm, growthWeightKg } from '../humans/LifeCycleSystem';
import { clamp, dist } from '../core/utils';
import type { HumanIndex } from '../family/GenealogySystem';

export interface DialogueBubble {
  speakerId: string;
  text: string;
  day: number;
}

const FOUNDERS: Array<{ name: string; sex: 'male' | 'female'; age: number }> = [
  { name: 'Arash', sex: 'male', age: 24 },
  { name: 'Kian', sex: 'male', age: 22 },
  { name: 'Mahsa', sex: 'female', age: 23 },
  { name: 'Niloofar', sex: 'female', age: 21 },
];

export class WorldManager {
  readonly rng: RNG;
  readonly clock = new WorldClock();
  readonly scheduler = new EventScheduler();
  readonly bus = new EventBus();
  readonly terrain: Terrain;
  readonly climate = new ClimateSystem();
  readonly ecosystem: Ecosystem;
  readonly biology = new BiologySystem();
  readonly reproduction = new ReproductionSystem();
  readonly decision = new DecisionSystem();
  readonly social: SocialSystem;
  readonly dialogue: DialogueSystem;
  readonly memories = new MemoryManager();
  readonly family = new FamilySystem();
  readonly settlementSys: SettlementSystem;
  readonly agriculture = new AgricultureSystem();
  readonly culture: CultureSystem;
  readonly knowledge = new KnowledgeSystem();
  readonly chronicle = new WorldChronicle();

  humans = new Map<string, Human>();
  index: HumanIndex = this.humans;
  counters = { births: 0, deaths: 0, nextHumanId: 1, nextEventId: 1, nextMemoryId: 1 };
  /** Recent dialogue lines for speech bubbles (renderer/UI). */
  dialogueFeed: DialogueBubble[] = [];
  /** Last social event (for toasts). */
  lastSocialEvent: SocialEvent | null = null;
  /** Camera position for LOD decisions (set by renderer). */
  cameraPos = { x: 0, z: 0 };
  /** Whether the AI brain is enabled (set by main). */
  brain: { decide: (h: Human, ctx: DecisionContext, brainCtx: { situation: string; season: string; weather: string; population: number; settlementFood: number; nearbyNames: string[] }, nowDays: number) => Action } | null = null;

  private seasonNotified = '';
  private decadeScheduledFor = -1;

  constructor(seed: number) {
    this.rng = new RNG(seed);
    this.terrain = new Terrain(seed);
    this.ecosystem = new Ecosystem(this.terrain, this.rng);
    this.ecosystem.generate();
    this.social = new SocialSystem(this.rng);
    this.dialogue = new DialogueSystem(this.rng);
    this.settlementSys = new SettlementSystem(this.rng);
    this.culture = new CultureSystem(this.rng);
    this.createFounders();
  }

  /* ---------------- Creation ---------------- */

  private createFounders(): void {
    for (const f of FOUNDERS) {
      const genotype = randomGenotype(this.rng);
      const h: Human = {
        id: `human_${String(this.counters.nextHumanId++).padStart(3, '0')}`,
        name: f.name,
        sex: f.sex,
        birthDay: -f.age * DAYS_PER_YEAR,
        generation: 0,
        alive: true,
        genotype,
        phenotype: phenotypeFromGenotype(genotype),
        heightCm: 0,
        weightKg: 0,
        health: this.rng.range(82, 98),
        nutrition: this.rng.range(70, 95),
        hydration: this.rng.range(70, 95),
        energy: this.rng.range(70, 95),
        immune: this.rng.range(60, 95),
        sick: false,
        needsCare: false,
        personality: randomPersonality(this.rng),
        emotions: baselineEmotions({} as never),
        goals: [],
        childrenIds: [],
        relationships: {},
        memories: [],
        knowledge: [],
        skills: {},
        position: { x: this.settlementSys.settlement.position.x + this.rng.range(-6, 6), z: this.settlementSys.settlement.position.z + this.rng.range(-6, 6) },
        heading: this.rng.range(0, Math.PI * 2),
        activity: 'idle',
        locationId: 'first_camp',
        lastAiDay: -999,
        lodTier: 0,
        visualSeed: this.rng.int(0, 99999),
      };
      h.emotions = baselineEmotions(h.personality);
      h.heightCm = growthHeightCm(h, 0);
      h.weightKg = growthWeightKg(h, 0);
      // Founders start with basic survival knowledge (they are adults).
      this.memories.learn(h, 'river_location', 60, 'experience', 0);
      this.memories.learn(h, 'foraging', 30, 'experience', 0);
      h.skills['foraging'] = this.rng.range(15, 40);
      h.skills['childcare'] = this.rng.range(10, 35);
      this.memories.add(h, 'episodic', 'I woke in an unknown valley. There are three others here. We must survive together.', 0.9, 0);
      generateLifeGoals(h, this.rng, 0);
      this.humans.set(h.id, h);
    }
    // Give founders distinct starting skills.
    const list = [...this.humans.values()];
    list[0].skills['building'] = 45;
    list[1].skills['hunting'] = 40;
    list[2].skills['medicine'] = 35;
    list[3].skills['storytelling'] = 40;
    this.chronicle.milestone(0, 0, 'founding', 'The First Dawn', 'Four strangers wake in an unknown valley. No home, no tools, no names for this land — only each other.', list.map((h) => h.id));
    this.chronicle.milestone(0, 0, 'first_camp', 'First Camp', 'The four survivors make a camp by the river and share what little food they have.', list.map((h) => h.id));
  }

  createChild(data: {
    name: string; sex: 'male' | 'female'; genotype: Human['genotype'];
    motherId: string; fatherId: string; birthDay: number; generation: number;
  }): Human {
    // Ensure a unique name among the living.
    let name = data.name;
    const taken = new Set([...this.humans.values()].filter((h) => h.alive).map((h) => h.name));
    let suffix = 0;
    while (taken.has(name)) {
      suffix++;
      name = `${data.name} ${suffix}`;
    }
    const mother = this.humans.get(data.motherId)!;
    const child: Human = {
      id: `human_${String(this.counters.nextHumanId++).padStart(3, '0')}`,
      name,
      sex: data.sex,
      birthDay: data.birthDay,
      generation: data.generation,
      alive: true,
      genotype: data.genotype,
      phenotype: phenotypeFromGenotype(data.genotype),
      heightCm: 0,
      weightKg: 0,
      health: this.rng.range(75, 95),
      nutrition: 85,
      hydration: 85,
      energy: 80,
      immune: this.rng.range(50, 90),
      sick: false,
      needsCare: true,
      personality: randomPersonality(this.rng),
      emotions: baselineEmotions(randomPersonality(this.rng)),
      goals: [],
      motherId: data.motherId,
      fatherId: data.fatherId,
      childrenIds: [],
      relationships: {},
      memories: [],
      knowledge: [],
      skills: {},
      position: { ...mother.position },
      heading: this.rng.range(0, Math.PI * 2),
      activity: 'idle',
      locationId: 'first_camp',
      lastAiDay: -999,
      lodTier: 0,
      visualSeed: this.rng.int(0, 99999),
    };
    child.emotions = baselineEmotions(child.personality);
    child.heightCm = growthHeightCm(child, data.birthDay);
    child.weightKg = growthWeightKg(child, data.birthDay);
    this.humans.set(child.id, child);
    return child;
  }

  /* ---------------- Main tick ---------------- */

  tick(simDtDays: number, realDtSeconds: number): void {
    const now = this.clock.absoluteDays;
    const season = this.clock.season;

    // Scheduled events (season turns, decade markers).
    for (const ev of this.scheduler.processDue(now)) {
      if (ev.type === 'season_change') {
        this.chronicle.record(now, this.clock.year, 'nature', `${ev.data.season} arrives`, `The land turns to ${ev.data.season}.`, [], 0.3);
      } else if (ev.type === 'decade') {
        this.chronicle.record(now, this.clock.year, 'milestone', `${ev.data.years} years of the world`, `A decade has passed since the First Dawn. Population: ${this.aliveHumans().length}.`, [], 0.6);
      }
    }
    if (this.seasonNotified !== season) {
      this.seasonNotified = season;
      this.scheduler.schedule(now + DAYS_PER_YEAR / 4, 'season_change', { season: this.nextSeason(season) });
    }
    const nextDecade = (Math.floor(now / (DAYS_PER_YEAR * 10)) + 1) * DAYS_PER_YEAR * 10;
    if (this.decadeScheduledFor !== nextDecade) {
      this.decadeScheduledFor = nextDecade;
      this.scheduler.schedule(nextDecade, 'decade', { years: Math.round(nextDecade / DAYS_PER_YEAR) });
    }

    // Environment.
    this.climate.tick(simDtDays, season, this.clock.seasonProgress, this.rng);
    this.ecosystem.tick(simDtDays, season, this.climate.growthFactor());
    this.settlementSys.tickConstruction(simDtDays);
    this.settlementSys.tickSpoilage(simDtDays);
    this.agriculture.tick(this.settlementSys.settlement, simDtDays, this.climate.growthFactor(), season);

    // Humans.
    const alive = this.aliveHumans();
    for (const h of alive) {
      this.tickHuman(h, simDtDays, realDtSeconds, now, season);
    }
    // Social proximity (staggered by decision rounds).
    this.tickSocial(alive, now);
    // Civilisation.
    this.tickCivilization(alive, now, season);

    // Growth & body.
    for (const h of alive) {
      if (!h.alive) continue;
      h.heightCm = growthHeightCm(h, now);
      h.weightKg = growthWeightKg(h, now);
    }
  }

  private nextSeason(s: string): string {
    return s === 'Spring' ? 'Summer' : s === 'Summer' ? 'Autumn' : s === 'Autumn' ? 'Winter' : 'Spring';
  }

  private tickHuman(h: Human, simDtDays: number, realDtSeconds: number, now: number, season: string): void {
    // LOD: far humans tick biology at half rate (still on the same clock).
    const lodFactor = h.lodTier >= 2 ? 0.5 : 1;
    this.biology.tick(h, simDtDays * lodFactor, {
      nowDays: now,
      season,
      hasShelter: this.settlementSys.hasShelter(),
      rng: this.rng,
      onDeath: (hh, cause) => this.handleDeath(hh, cause),
      onIllness: (hh, name) => {
        this.memories.add(hh, 'emotional', `I fell ill with ${name}.`, 0.6, now);
      },
    });
    if (!h.alive) return;

    // Infants and toddlers are carried — they move with their mother
    // (or nearest living parent).
    const carriedStage = lifeStage(h, now);
    if (carriedStage === 'infant' || carriedStage === 'toddler') {
      const parents = this.family.parents(this.index, h.id);
      const carrier =
        parents.find((p) => p.alive && p.id === h.motherId) ?? parents.find((p) => p.alive);
      if (carrier) {
        h.position.x = carrier.position.x;
        h.position.z = carrier.position.z;
      }
    }

    tickEmotions(h, simDtDays);
    this.social.tickLoneliness(h, this.nearbyCount(h), simDtDays);

    // Care deficit harms neglected children.
    if (isDependent(h, now)) {
      const deficit = this.family.careDeficit(this.index, h.id, now);
      if (deficit > 0.4) {
        h.health = clamp(h.health - simDtDays * deficit * 2, 0, 100);
        applyEmotion(h, 'sadness', simDtDays * 2);
        if (h.health <= 0) this.handleDeath(h, 'neglect');
      }
    }

    // Pregnancy progression & birth (scheduled on the WorldClock).
    if (h.pregnant) {
      const due = this.reproduction.checkPregnancy(h, this.reproductionContext());
      if (due) this.handleBirth(h);
    }

    // Conception attempts for partnered couples (checked once per tick).
    if (h.partnerId && h.sex === 'female' && !h.pregnant) {
      const partner = this.humans.get(h.partnerId);
      if (partner && partner.alive && dist(h.position.x, h.position.z, partner.position.x, partner.position.z) < 12) {
        this.reproduction.tryConceive(h, partner, this.reproductionContext());
      }
    }

    // Action progression & movement.
    this.tickAction(h, simDtDays, realDtSeconds, now);

    // Re-decide periodically.
    const interval = h.lodTier >= 1 ? 1.0 : 0.3;
    if (now - (h as Human & { _nextDecision?: number })._nextDecision! >= interval || !(h as Human & { _nextDecision?: number })._nextDecision) {
      (h as Human & { _nextDecision?: number })._nextDecision = now;
      this.decideFor(h, now);
    }
  }

  private nearbyCount(h: Human): number {
    let n = 0;
    for (const o of this.humans.values()) {
      if (!o.alive || o.id === h.id) continue;
      if (dist(h.position.x, h.position.z, o.position.x, o.position.z) < 8) n++;
    }
    return n;
  }

  private nearestParentPos(h: Human): { x: number; z: number } | undefined {
    const parents = this.family.parents(this.index, h.id);
    if (parents.length === 0) return undefined;
    let best = parents[0];
    let bestD = Infinity;
    for (const p of parents) {
      const d = dist(h.position.x, h.position.z, p.position.x, p.position.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return { ...best.position };
  }

  private distToNearestParent(h: Human): number {
    const pos = this.nearestParentPos(h);
    if (!pos) return 0;
    return dist(h.position.x, h.position.z, pos.x, pos.z);
  }

  private nearbyHumans(h: Human, radius: number): Human[] {
    const out: Human[] = [];
    for (const o of this.humans.values()) {
      if (!o.alive || o.id === h.id) continue;
      if (dist(h.position.x, h.position.z, o.position.x, o.position.z) < radius) out.push(o);
    }
    return out;
  }

  /* ---------------- Decisions & actions ---------------- */

  private decideFor(h: Human, now: number): void {
    // An action is only "done" when BOTH its sim-time duration and its
    // minimum real-time duration have elapsed (same condition as tickAction).
    // Checking only elapsedDays here would abandon actions one tick early
    // and reset their progress forever.
    const cur = h.currentAction;
    const curReal = cur ? ((cur as Action & { _realElapsed?: number })._realElapsed ?? 0) : 0;
    const curComplete = cur
      ? cur.elapsedDays >= cur.durationDays && curReal >= this.minRealSeconds(cur.type)
      : false;
    if (cur && !curComplete) {
      // Survival actions run to completion unless the human is near death —
      // a starving person finishes gathering, eats, THEN drinks/sleeps.
      // Discretionary actions (exploring, building, socialising...) yield to
      // any critical need (spec §5: behaviour is the conflict between needs).
      const aType = cur.type;
      const survival = ['gather_food', 'eat_from_stockpile', 'drink', 'hunt', 'sleep', 'care_child'].includes(aType);
      const critical = survival
        ? h.health < 20 || h.hydration < 15 || h.nutrition < 12
        : h.hydration < 25 || h.nutrition < 25 || h.energy < 15 || h.health < 30;
      if (!critical) return;
      h.currentAction = undefined;
    }
    const ctx = this.buildDecisionContext(h, now);
    const brainCtx = {
      situation: this.describeSituation(h, ctx),
      season: this.clock.season,
      weather: this.climate.describe(),
      population: this.aliveHumans().length,
      settlementFood: this.settlementSys.settlement.food,
      nearbyNames: ctx.nearby.map((n) => n.name),
    };
    const action = this.brain
      ? this.brain.decide(h, ctx, brainCtx, now)
      : this.decision.decide(h, ctx);
    this.startAction(h, action, now);
  }

  private buildDecisionContext(h: Human, now: number): DecisionContext {
    const nearby = this.nearbyHumans(h, 12);
    const berries = this.ecosystem.nearest('berries', h.position.x, h.position.z);
    const trees = this.ecosystem.nearest('trees', h.position.x, h.position.z);
    const stone = this.ecosystem.nearest('stone', h.position.x, h.position.z);
    const water = this.ecosystem.findWater(h.position.x, h.position.z);
    const game = this.ecosystem.nearest('game', h.position.x, h.position.z);
    const site = this.settlementSys.settlement.buildings.find((b) => !b.complete);
    const farm = this.settlementSys.settlement.buildings.find((b) => b.kind === 'farm' && b.complete);
    return {
      rng: this.rng,
      nowDays: now,
      nearby,
      foodPatchPos: berries?.position,
      waterPos: water, // findWater returns {x, z} directly
      woodPos: trees?.position,
      stonePos: stone?.position,
      gamePos: game?.position,
      stockpileFood: this.settlementSys.settlement.food,
      stockpileWood: this.settlementSys.settlement.wood,
      stockpileStone: this.settlementSys.settlement.stone,
      hasShelter: this.settlementSys.hasShelter(),
      expansionNeeded: this.expansionNeeded(),
      dependentChildren: this.family.dependentChildren(this.index, h.id, now),
      constructionSite: site ? { x: site.position.x, z: site.position.z, kind: site.kind } : undefined,
      farmAction: farm?.crop?.ready ? 'harvest' : farm && !farm.crop?.planted ? 'plant' : undefined,
      farmPos: farm?.position,
      isNight: !this.clock.isDaytime,
      isWinter: this.clock.season === 'Winter',
      homePos: { ...this.settlementSys.settlement.position },
      distToHome: dist(h.position.x, h.position.z, this.settlementSys.settlement.position.x, this.settlementSys.settlement.position.z),
      nearestParentPos: this.nearestParentPos(h),
      distToParent: this.distToNearestParent(h),
    };
  }

  private describeSituation(h: Human, ctx: DecisionContext): string {
    const parts: string[] = [];
    if (h.nutrition < 35) parts.push('hungry');
    if (h.hydration < 35) parts.push('thirsty');
    if (h.energy < 30) parts.push('exhausted');
    if (h.sick) parts.push(`sick with ${h.sickName}`);
    if (h.pregnant) parts.push('pregnant');
    if (ctx.dependentChildren.length > 0) parts.push(`caring for ${ctx.dependentChildren.length} child(ren)`);
    if (h.partnerId) parts.push('in a partnership');
    return parts.join(', ') || 'ordinary day';
  }

  startAction(h: Human, action: Action, now: number): void {
    h.currentAction = { ...action, elapsedDays: 0 };
    h.activity = this.activityFor(action.type);
    if (action.type === 'explore' && !action.targetPos) {
      const angle = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(20, 55);
      action.targetPos = {
        x: clamp(h.position.x + Math.cos(angle) * d, -100, 100),
        z: clamp(h.position.z + Math.sin(angle) * d, -100, 100),
      };
      h.currentAction.targetPos = action.targetPos;
    }
    void now;
  }

  private activityFor(type: string): Human['activity'] {
    switch (type) {
      case 'gather_food': case 'gather_wood': case 'gather_stone': return 'gathering';
      case 'eat_from_stockpile': return 'eating';
      case 'drink': return 'drinking';
      case 'sleep': return 'sleeping';
      case 'build': return 'building';
      case 'farm': return 'farming';
      case 'socialize': case 'court': case 'bond': case 'resolve_conflict': return 'socializing';
      case 'care_child': return 'caring';
      case 'hunt': return 'hunting';
      case 'explore': case 'migrate': return 'exploring';
      case 'return_home': return 'walking';
      case 'play': return 'playing';
      case 'learn': case 'teach': case 'practice_skill': return 'learning';
      case 'rest': return 'resting';
      default: return 'idle';
    }
  }

  private tickAction(h: Human, simDtDays: number, realDtSeconds: number, now: number): void {
    const a = h.currentAction;
    if (!a) {
      h.activity = 'idle';
      return;
    }
    // Movement toward target (real-time, Level-1 simulation per spec §3).
    let arrived = true;
    if (a.targetPos) {
      const d = dist(h.position.x, h.position.z, a.targetPos.x, a.targetPos.z);
        if (d > 1.6) {
          const stage = lifeStage(h, now);
          if (stage === 'infant' || stage === 'toddler') {
          // Infants are carried — arrival distance is irrelevant.
          h.position.x = a.targetPos.x;
          h.position.z = a.targetPos.z;
        } else {
          arrived = false;
          let speed = stage === 'child' ? 5.5 : stage === 'elder' ? 5 : 9;
          if (h.hydration < 30 || h.nutrition < 30 || a.type === 'explore') speed *= 1.6; // hurry
          speed /= this.terrain.moveCost(h.position.x, h.position.z);
          const step = Math.min(d, speed * realDtSeconds);
          const dx = (a.targetPos.x - h.position.x) / d;
          const dz = (a.targetPos.z - h.position.z) / d;
          h.position.x += dx * step;
          h.position.z += dz * step;
          h.heading = Math.atan2(dx, dz);
          h.activity = 'walking';
        }
      }
    }
    if (arrived) {
      h.activity = this.activityFor(a.type);
      a.elapsedDays += simDtDays;
      (a as Action & { _realElapsed?: number })._realElapsed =
        ((a as Action & { _realElapsed?: number })._realElapsed ?? 0) + realDtSeconds;
      const realElapsed = (a as Action & { _realElapsed?: number })._realElapsed!;
      const minReal = this.minRealSeconds(a.type);
      if (a.elapsedDays >= a.durationDays && realElapsed >= minReal) {
        this.completeAction(h, a, now);
        h.currentAction = undefined;
        h.activity = 'idle';
      }
    }
  }

  private minRealSeconds(type: string): number {
    switch (type) {
      case 'sleep': return 2.5;
      case 'gather_food': case 'gather_wood': case 'gather_stone': case 'hunt': return 1.8;
      case 'build': case 'farm': return 2;
      case 'socialize': case 'court': case 'bond': return 1.5;
      case 'care_child': return 1.5;
      case 'eat_from_stockpile': case 'drink': return 1;
      default: return 0.8;
    }
  }

  private completeAction(h: Human, a: Action, now: number): void {
    const s = this.settlementSys.settlement;
    switch (a.type) {
      case 'eat_from_stockpile': {
        if (s.food >= 1) {
          s.food -= 1;
          this.biology.eat(h, 45);
          satisfyGoals(h, 'eat_from_stockpile');
        }
        break;
      }
      case 'gather_food': {
        // Desperation: if nothing is ripe, glean the least-depleted patch nearby
        // (marginal but real yield — no food appears from nowhere).
        const patch = this.ecosystem.nearest('berries', h.position.x, h.position.z)
          ?? this.ecosystem.nearest('berries', h.position.x, h.position.z, 0.01);
        // The forager eats part of the harvest and carries the rest home
        // to the settlement stockpile — food is never created from nothing.
        if (patch) {
          const yieldAmt = this.ecosystem.harvest(patch, h.skills['foraging'] ?? 0);
          this.biology.eat(h, yieldAmt * 90);
          s.food += yieldAmt * 9;
          this.knowledge.practice(h, 'foraging', 1.5);
          this.knowledge.practice(h, 'farming', 0.35); // observing plants while foraging
          this.memories.learn(h, 'foraging', 2, 'experience', now);
          if (yieldAmt > 0.15) s.seeds += 0.5;
        }
        break;
      }
      case 'gather_wood': {
        const patch = this.ecosystem.nearest('trees', h.position.x, h.position.z);
        if (patch) {
          const y = this.ecosystem.harvest(patch, h.skills['building'] ?? 0);
          s.wood += y * 14;
          this.knowledge.practice(h, 'building', 0.8);
        }
        break;
      }
      case 'gather_stone': {
        const patch = this.ecosystem.nearest('stone', h.position.x, h.position.z);
        if (patch) {
          const y = this.ecosystem.harvest(patch, 0);
          s.stone += y * 10;
        }
        break;
      }
      case 'drink': {
        this.biology.drink(h, 65);
        break;
      }
      case 'sleep': {
        this.biology.rest(h, 30);
        break;
      }
      case 'socialize': {
        const other = this.nearbyHumans(h, 6)[0];
        if (other) {
          this.social.friendly(h, other, now, 1);
          const intent = this.dialogue.chooseIntent(h, other, now);
          this.addDialogue(h, other, intent, now);
          const fev = this.social.friendshipEvent(h, other, now);
          if (fev) this.handleSocialEvent(fev);
        }
        break;
      }
      case 'court': {
        // Pursue a SINGLE opposite-sex adult nearby — never someone already
        // partnered. Prefer the one we already feel warmest toward.
        const candidates = this.nearbyHumans(h, 6)
          .filter((o) => o.sex !== h.sex && isAdult(o, now) && !o.partnerId)
          .sort((a, b) =>
            ((h.relationships[b.id]?.affinity ?? 0) - (h.relationships[a.id]?.affinity ?? 0)));
        const other = candidates[0];
        if (other) {
          this.social.friendly(h, other, now, 1.2);
          const ev = this.social.tryRomance(h, other, this.index, now);
          if (ev) this.handleSocialEvent(ev);
        }
        break;
      }
      case 'bond': {
        const partner = h.partnerId ? this.humans.get(h.partnerId) : undefined;
        if (partner && partner.alive) this.social.friendly(h, partner, now, 1.1);
        break;
      }
      case 'care_child': {
        const child = a.targetId
          ? this.humans.get(a.targetId)
          : this.family.dependentChildren(this.index, h.id, now).reduce<(Human | undefined)>(
              (worst, c) => (!worst || 100 - c.hydration + 100 - c.nutrition > 100 - worst.hydration + 100 - worst.nutrition ? c : worst),
              undefined,
            );
        if (child && child.alive) {
          // Causal feeding: from the shared stockpile if there is food,
          // otherwise the parent nourishes the child from their own body.
          if (s.food >= 1) {
            s.food -= 1;
            this.biology.eat(child, 45);
          } else if (h.nutrition > 25) {
            h.nutrition = clamp(h.nutrition - 15, 0, 100);
            this.biology.eat(child, 30);
          }
          // Parents carry a waterskin — they share their own water with the
          // child. The parent pays a small hydration cost (min 0).
          h.hydration = clamp(h.hydration - 5, 0, 100);
          this.biology.drink(child, 40);
          child.health = clamp(child.health + 8, 0, 100);
          applyEmotion(child, 'happiness', 6);
          applyEmotion(h, 'affection', 4);
          this.knowledge.practice(h, 'childcare', 1);
        }
        break;
      }
      case 'build': {
        const site = s.buildings.find((b) => !b.complete);
        if (site) {
          site.progress = clamp(site.progress + 0.25 + (h.skills['building'] ?? 0) / 200, 0, 1);
          this.knowledge.practice(h, 'building', 1.2);
          if (site.progress >= 1 && !site.complete) {
            site.complete = true;
            this.handleBuildingComplete(site, now);
          }
        } else {
          this.tryStartConstruction(h, now);
        }
        break;
      }
      case 'farm': {
        const farm = s.buildings.find((b) => b.kind === 'farm' && b.complete);
        if (farm) {
          if (farm.crop?.ready) {
            const gained = this.agriculture.harvest(s, farm, h.skills['farming'] ?? 0);
            this.chronicle.milestone(now, this.clock.year, 'first_harvest', 'First Harvest', `${h.name} harvests the first crops. The camp's food stores grow.`, [h.id]);
            this.culture.noteEvent('harvest', 3, 'Harvest Festival');
            this.memories.add(h, 'episodic', `I harvested ${Math.round(gained)} food from the farm.`, 0.5, now);
          } else if (farm.crop && !farm.crop.planted) {
            if (this.agriculture.plant(s, farm, h.skills['farming'] ?? 0, this.clock.season)) {
              this.knowledge.practice(h, 'farming', 2);
              this.culture.learnWord('plant');
            }
          }
        }
        break;
      }
      case 'hunt': {
        const patch = this.ecosystem.nearest('game', h.position.x, h.position.z);
        const skill = h.skills['hunting'] ?? 0;
        if (patch && this.rng.chance(0.35 + skill / 150)) {
          const meat = 3 + skill / 12;
          s.food += meat;
          this.ecosystem.rabbits = clamp(this.ecosystem.rabbits - 1, 0, 60);
          this.knowledge.practice(h, 'hunting', 1.5);
          this.memories.add(h, 'episodic', 'I caught game and brought home meat.', 0.6, now);
        }
        break;
      }
      case 'explore': {
        this.knowledge.practice(h, 'navigation', 1.5);
        this.memories.learn(h, 'navigation', 2, 'experience', now);
        const patch = this.ecosystem.nearest('berries', h.position.x, h.position.z);
        if (patch && this.rng.chance(0.4)) {
          this.memories.add(h, 'semantic', `I found berry bushes at (${Math.round(patch.position.x)}, ${Math.round(patch.position.z)}).`, 0.5, now);
        }
        break;
      }
      case 'practice_skill': {
        const skills = ['foraging', 'building', 'farming', 'toolmaking', 'medicine', 'storytelling'];
        const skill = this.rng.pick(skills)!;
        this.knowledge.practice(h, skill, 2);
        break;
      }
      case 'play': {
        applyEmotion(h, 'happiness', 8);
        const other = this.nearbyHumans(h, 6)[0];
        if (other) this.social.friendly(h, other, now, 0.6);
        break;
      }
      case 'learn': {
        const taught = this.knowledge.teach(this.index, h, now);
        if (taught) {
          this.memories.learn(h, taught, 3, 'taught', now);
          applyEmotion(h, 'happiness', 3);
        }
        break;
      }
      case 'teach': {
        const child = this.nearbyHumans(h, 8).find((o) => isDependent(o, now));
        if (child) this.knowledge.teach(this.index, child, now);
        break;
      }
      case 'resolve_conflict': {
        const rival = this.nearbyHumans(h, 8).find((o) => (h.relationships[o.id]?.tension ?? 0) > 30);
        if (rival) {
          this.social.friendly(h, rival, now, 0.8);
          const r = this.social.getRelationship(h, rival);
          r.tension = clamp(r.tension - 15, 0, 100);
          this.chronicle.record(now, this.clock.year, 'social', 'Conflict resolved', `${h.name} and ${rival.name} settle their differences.`, [h.id, rival.id], 0.5);
        }
        break;
      }
      case 'migrate': {
        // Long-distance exploration (full migration arrives with larger maps).
        h.position.x = clamp(h.position.x + this.rng.range(-120, 120), -190, 190);
        h.position.z = clamp(h.position.z + this.rng.range(-120, 120), -190, 190);
        this.memories.add(h, 'episodic', 'I travelled far from camp to see what lies beyond.', 0.7, now);
        break;
      }
      case 'rest': {
        this.biology.rest(h, 12);
        break;
      }
      default:
        break;
    }
  }

  /** Does the settlement still lack something useful to build? */
  private expansionNeeded(): boolean {
    const buildings = this.settlementSys.settlement.buildings;
    const has = (k: string) => buildings.some((b) => b.kind === k && b.complete);
    const adults = [...this.humans.values()].filter((h) => h.alive && isAdult(h, this.clock.absoluteDays)).length;
    if (!has('hut') && adults >= 2) return true;
    if (!has('storage')) return true;
    if (!has('farm') && [...this.humans.values()].some((h) => h.alive && (h.skills['farming'] ?? 0) > 0)) return true;
    if (!has('well')) return true;
    return false;
  }

  private tryStartConstruction(h: Human, now: number): void {
    const s = this.settlementSys.settlement;
    const adults = this.aliveHumans().filter((x) => isAdult(x, now)).length;
    // Priority: shelter first, then hut, storage, farm, well.
    const has = (k: string) => s.buildings.some((b) => b.kind === k);
    let kind: 'shelter' | 'hut' | 'storage' | 'farm' | 'well' | null = null;
    if (!has('shelter') && !has('hut')) kind = 'shelter';
    else if (!has('hut') && adults >= 2) kind = 'hut';
    else if (!has('storage')) kind = 'storage';
    else if (!has('farm') && (h.skills['farming'] ?? 0) >= 1) kind = 'farm';
    else if (!has('well')) kind = 'well';
    if (!kind) return;
    const pos = {
      x: s.position.x + this.rng.range(-14, 14),
      z: s.position.z + this.rng.range(-14, 14),
    };
    const b = this.settlementSys.startConstruction(kind, pos);
    if (b) {
      this.memories.add(h, 'episodic', `I began building a ${kind}.`, 0.5, now);
      this.culture.learnWord(kind);
    }
  }

  /* ---------------- Social tick ---------------- */

  private tickSocial(alive: Human[], now: number): void {
    // Pairwise proximity interactions (population is small enough for O(n²)
    // at decision frequency; LOD tiers reduce work for large populations).
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        if (!b.alive) continue;
        const d = dist(a.position.x, a.position.z, b.position.x, b.position.z);
        if (d > 5) continue;
        const ra = a.relationships[b.id];
        const since = ra ? now - ra.lastInteractionDay : Infinity;
        if (since < 0.4) continue; // don't spam
        // Interaction type from context.
        const roll = this.rng.next();
        const tension = Math.max(ra?.tension ?? 0, b.relationships[a.id]?.tension ?? 0);
        if (tension > 55 && roll < 0.4) {
          const ev = this.social.conflict(a, b, now);
          this.handleSocialEvent(ev);
          this.addDialogue(a, b, 'disagree', now);
        } else if (a.nutrition < 50 && b.nutrition > 65 && roll < 0.3) {
          this.social.friendly(a, b, now, 1);
          this.addDialogue(a, b, 'share_food', now);
          this.biology.eat(a, 15);
        } else if (roll < 0.55) {
          this.social.friendly(a, b, now, 1);
          if (this.rng.chance(0.5)) {
            const intent = this.dialogue.chooseIntent(a, b, now);
            this.addDialogue(a, b, intent, now);
          }
          const fev = this.social.friendshipEvent(a, b, now);
          if (fev) this.handleSocialEvent(fev);
        }
        // First meeting milestone.
        if (!ra || ra.familiarity < 25) {
          const mev = this.social.meet(a, b, now);
          if (mev) {
            this.chronicle.milestone(now, this.clock.year, 'first_meeting', 'First Meeting', `${a.name} and ${b.name} meet and speak for the first time.`, [a.id, b.id]);
          }
        }
      }
    }
  }

  private addDialogue(a: Human, b: Human, intent: Parameters<DialogueSystem['exchange']>[2], now: number): void {
    const lines = this.dialogue.exchange(a, b, intent, now);
    for (const line of lines) {
      this.dialogueFeed.push({ speakerId: line.speakerId, text: line.text, day: now });
    }
    if (this.dialogueFeed.length > 40) this.dialogueFeed = this.dialogueFeed.slice(-40);
  }

  private handleSocialEvent(ev: SocialEvent): void {
    this.lastSocialEvent = ev;
    const now = ev.day;
    if (ev.kind === 'friendship') {
      this.chronicle.milestone(now, this.clock.year, 'first_friendship', 'First Friendship', `${ev.a.name} and ${ev.b.name} become friends.`, [ev.a.id, ev.b.id]);
      this.memories.add(ev.a, 'social', `I became friends with ${ev.b.name}.`, 0.8, now, [ev.b.id]);
      this.memories.add(ev.b, 'social', `I became friends with ${ev.a.name}.`, 0.8, now, [ev.a.id]);
    } else if (ev.kind === 'partnership') {
      this.chronicle.milestone(now, this.clock.year, 'first_family', 'First Family', `${ev.a.name} and ${ev.b.name} choose each other as partners. The first family is formed.`, [ev.a.id, ev.b.id]);
      this.chronicle.record(now, this.clock.year, 'social', 'Partnership formed', `${ev.a.name} and ${ev.b.name} become partners.`, [ev.a.id, ev.b.id], 0.7);
      this.memories.add(ev.a, 'family', `I chose ${ev.b.name} as my partner.`, 0.9, now, [ev.b.id]);
      this.memories.add(ev.b, 'family', `I chose ${ev.a.name} as my partner.`, 0.9, now, [ev.a.id]);
      const fam = this.family.ensureFamily(ev.a.id, ev.b.id);
      ev.a.familyId = fam.id;
      ev.b.familyId = fam.id;
      addGoal(ev.a, 'long', 'Raise a family together', 'find_partner', 0.6, now);
      addGoal(ev.b, 'long', 'Raise a family together', 'find_partner', 0.6, now);
    } else if (ev.kind === 'conflict') {
      this.chronicle.record(now, this.clock.year, 'social', 'Conflict', `${ev.a.name} and ${ev.b.name} quarrel.`, [ev.a.id, ev.b.id], 0.45);
      this.memories.add(ev.a, 'social', `I argued with ${ev.b.name}.`, 0.6, now, [ev.b.id]);
    }
    this.bus.emit('social', ev);
  }

  /* ---------------- Birth & death ---------------- */

  private reproductionContext() {
    return {
      index: this.index,
      rng: this.rng,
      nowDays: this.clock.absoluteDays,
      wantsChild: (h: Human) => this.wantsChild(h),
      onConception: (mother: Human, father: Human) => {
        this.memories.add(mother, 'family', `I am expecting a child with ${father.name}.`, 0.9, this.clock.absoluteDays, [father.id]);
        this.memories.add(father, 'family', `${mother.name} is expecting our child.`, 0.9, this.clock.absoluteDays, [mother.id]);
        applyEmotion(mother, 'happiness', 10);
        applyEmotion(father, 'happiness', 10);
      },
      onBirth: (child: Human, mother: Human, father: Human) => this.handleBirthRecord(child, mother, father),
      onMiscarriage: (mother: Human, cause: string) => {
        this.chronicle.record(this.clock.absoluteDays, this.clock.year, 'death', 'A child lost', `${mother.name} lost her unborn child (${cause}).`, [mother.id], 0.6);
        applyEmotion(mother, 'sadness', 25);
        this.memories.add(mother, 'emotional', `I lost my unborn child to ${cause}.`, 0.95, this.clock.absoluteDays);
      },
      createChild: (data: { name: string; sex: 'male' | 'female'; genotype: Human['genotype']; motherId: string; fatherId: string; birthDay: number; generation: number }) =>
        this.createChild(data),
      generateName: (sex: 'male' | 'female') => this.culture.generatePersonalName(sex),
    };
  }

  private wantsChild(h: Human): boolean {
    if (!isAdult(h, this.clock.absoluteDays)) return false;
    if (!h.partnerId) return false;
    if (h.nutrition < 40 || h.health < 40) return false;
    const age = ageYears(h, this.clock.absoluteDays);
    if (age < 20) return this.rng.chance(0.2);
    return true;
  }

  private handleBirth(mother: Human): void {
    const child = this.reproduction.giveBirth(mother, this.reproductionContext());
    if (!child) return;
    this.counters.births++;
    // The child remembers his father even if the father died before the birth —
    // the mother's partnerId is cleared on widowhood, so read parentage from the child.
    const father = (child.fatherId ? this.humans.get(child.fatherId) : undefined)
      ?? (mother.partnerId ? this.humans.get(mother.partnerId) : undefined);
    if (!father) {
      // Birth without a registered father is impossible in this world — skip safely.
      this.counters.births--;
      return;
    }
    const fam = this.family.ensureFamily(mother.id, father.id);
    fam.childIds.push(child.id);
    child.familyId = fam.id;
    this.memories.add(mother, 'family', `Our child ${child.name} was born.`, 1, this.clock.absoluteDays, [child.id, father.id]);
    this.memories.add(father, 'family', `Our child ${child.name} was born.`, 1, this.clock.absoluteDays, [child.id, mother.id]);
    applyEmotion(mother, 'happiness', 20);
    applyEmotion(father, 'happiness', 20);
    generateLifeGoals(child, this.rng, this.clock.absoluteDays);
    this.bus.emit('birth', { child, mother, father });
  }

  private handleBirthRecord(child: Human, mother: Human, father: Human): void {
    this.chronicle.milestone(this.clock.absoluteDays, this.clock.year, 'first_birth', 'First Birth', `${child.name} is born to ${mother.name} and ${father.name} — the first child of this world.`, [child.id, mother.id, father.id]);
    this.chronicle.record(this.clock.absoluteDays, this.clock.year, 'birth', 'A child is born', `${child.name} (${child.sex}) is born to ${mother.name} and ${father.name}.`, [child.id, mother.id, father.id], 0.75);
    this.culture.noteEvent('birth', 3, 'Naming Ceremony');
  }

  handleDeath(h: Human, cause: string): void {
    if (!h.alive) return;
    h.alive = false;
    h.deathDay = this.clock.absoluteDays;
    h.causeOfDeath = cause;
    h.activity = 'dead';
    h.currentAction = undefined;
    this.counters.deaths++;
    const age = Math.floor(ageYears(h, this.clock.absoluteDays));
    this.chronicle.milestone(this.clock.absoluteDays, this.clock.year, 'first_death', 'First Death', `${h.name} dies of ${cause} at age ${age}. The world mourns its first loss.`, [h.id]);
    this.chronicle.record(this.clock.absoluteDays, this.clock.year, 'death', `${h.name} dies`, `${h.name} died of ${cause} at age ${age} (generation ${h.generation}).`, [h.id], 0.7);
    // Grief ripples through family & friends.
    for (const other of this.humans.values()) {
      if (!other.alive || other.id === h.id) continue;
      const r = other.relationships[h.id];
      if (other.partnerId === h.id || other.motherId === h.id || other.fatherId === h.id || (r && r.affinity > 40)) {
        applyEmotion(other, 'sadness', 20);
        applyEmotion(other, 'loneliness', 10);
        this.memories.add(other, 'emotional', `${h.name} died of ${cause}.`, 0.95, this.clock.absoluteDays, [h.id]);
      }
    }
    if (h.partnerId) {
      const partner = this.humans.get(h.partnerId);
      if (partner) this.social.endPartnership(partner, h);
    }
    if (this.settlementSys.settlement.leaderId === h.id) {
      this.settlementSys.settlement.leaderId = undefined;
    }
    this.bus.emit('death', { human: h, cause });
  }

  /* ---------------- Civilisation tick ---------------- */

  private tickCivilization(alive: Human[], now: number, season: string): void {
    void season;
    const s = this.settlementSys.settlement;
    // Stockpile consumption: the community eats from stores when hungry.
    // (Individual eating is handled by actions; this is the shared reserve.)
    // Leadership & rank emerge from real conditions.
    const leader = this.settlementSys.updateLeadership(alive, now);
    if (leader && s.leaderId !== leader.id) {
      this.chronicle.milestone(now, this.clock.year, 'first_chief', 'First Leader', `${leader.name} is recognised as the community's leader — chosen by trust, not by birth.`, [leader.id]);
      this.culture.learnWord('leader');
    }
    const prevKind = s.kind;
    this.settlementSys.updateRank(alive, now);
    if (s.kind !== prevKind) {
      const newName = this.culture.generatePlaceName();
      s.name = newName;
      this.chronicle.milestone(now, this.clock.year, `first_${s.kind}`, `First ${s.kind === 'village' ? 'Village' : 'Town'}`, `The camp grows into a ${s.kind} and takes the name ${newName}.`, []);
      this.culture.learnWord(s.kind);
    }
    // LOD tiers from camera distance.
    for (const h of alive) {
      const d = dist(h.position.x, h.position.z, this.cameraPos.x, this.cameraPos.z);
      h.lodTier = d > 160 ? 2 : d > 80 ? 1 : 0;
    }
    // Knowledge transmission pressure: children learn from nearby adults.
    for (const h of alive) {
      if (isDependent(h, now) && this.rng.chance(0.1)) {
        this.knowledge.teach(this.index, h, now);
      }
    }
    // Personality drift over years.
    if (this.rng.chance(0.02)) {
      for (const h of alive) {
        driftPersonality(h.personality, this.rng, 1);
      }
    }
  }

  private handleBuildingComplete(b: { kind: string; id: string }, now: number): void {
    if (b.kind === 'shelter' || b.kind === 'hut') {
      this.chronicle.milestone(now, this.clock.year, 'first_shelter', 'First Shelter', 'The survivors build their first shelter against wind and winter.', []);
    } else if (b.kind === 'farm') {
      this.chronicle.milestone(now, this.clock.year, 'first_farm', 'First Farm', 'A plot of land is cleared and planted. Agriculture begins.', []);
    } else if (b.kind === 'storage') {
      this.culture.learnWord('storage');
    }
    this.bus.emit('building', b);
  }

  /* ---------------- Queries ---------------- */

  aliveHumans(): Human[] {
    return [...this.humans.values()].filter((h) => h.alive);
  }

  getHuman(id: string): Human | undefined {
    return this.humans.get(id);
  }

  populationStats(now: number) {
    const alive = this.aliveHumans();
    const byStage: Record<string, number> = {};
    let maxGen = 0;
    for (const h of alive) {
      const st = lifeStage(h, now);
      byStage[st] = (byStage[st] ?? 0) + 1;
      maxGen = Math.max(maxGen, h.generation);
    }
    return {
      alive: alive.length,
      total: this.humans.size,
      births: this.counters.births,
      deaths: this.counters.deaths,
      byStage,
      currentGeneration: maxGen + 1,
      avgAge: alive.length ? alive.reduce((s, h) => s + ageYears(h, now), 0) / alive.length : 0,
    };
  }

  /* ---------------- Persistence ---------------- */

  serialize() {
    return {
      version: 1,
      seed: 0, // replaced by SaveManager
      rngState: this.rng.getState(),
      clockDays: this.clock.absoluteDays,
      humans: [...this.humans.values()].map((h) => this.serializeHuman(h)),
      chronicle: this.chronicle.serialize(),
      settlement: this.settlementSys.serialize(),
      ecosystem: this.ecosystem.serialize(),
      scheduler: this.scheduler.serialize(),
      counters: { ...this.counters },
      culture: this.culture.serialize(),
      families: this.family.serialize(),
      savedAtRealMs: Date.now(),
    };
  }

  private serializeHuman(h: Human): Human {
    const copy: Human = {
      ...h,
      genotype: { ...h.genotype, eyeAlleles: [...h.genotype.eyeAlleles] as [number, number], hairAlleles: [...h.genotype.hairAlleles] as [number, number] },
      phenotype: { ...h.phenotype },
      personality: { ...h.personality },
      emotions: { ...h.emotions },
      goals: h.goals.map((g) => ({ ...g })),
      childrenIds: [...h.childrenIds],
      relationships: Object.fromEntries(Object.entries(h.relationships).map(([k, v]) => [k, { ...v }])),
      memories: h.memories.map((m) => ({ ...m, relatedIds: [...m.relatedIds] })),
      knowledge: h.knowledge.map((k) => ({ ...k })),
      skills: { ...h.skills },
      position: { ...h.position },
      currentAction: h.currentAction ? { ...h.currentAction, elapsedDays: 0 } : undefined,
      pregnant: h.pregnant ? { ...h.pregnant } : undefined,
    };
    return copy;
  }

  deserialize(data: ReturnType<WorldManager['serialize']>): void {
    this.rng.setState(data.rngState);
    this.clock.absoluteDays = data.clockDays;
    this.humans = new Map(data.humans.map((h) => [h.id, h]));
    this.index = this.humans;
    this.chronicle.deserialize(data.chronicle);
    this.settlementSys.deserialize(data.settlement);
    this.ecosystem.deserialize(data.ecosystem);
    this.scheduler.deserialize(data.scheduler);
    this.counters = { ...data.counters };
    this.culture.deserialize(data.culture);
    this.family.deserialize(data.families);
    this.dialogueFeed = [];
  }

  /** PREGNANCY_DAYS re-export for tests/UI. */
  static PREGNANCY_DAYS = PREGNANCY_DAYS;
}
