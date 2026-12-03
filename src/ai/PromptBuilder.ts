/**
 * Prompt construction (spec §28): the character only sees what they could
 * plausibly know — their own state, memories and observations. No global
 * world state leaks into the prompt (spec §12, §36 AI tests).
 */
import type { Human } from '../core/types';
import { ageYears, lifeStage } from '../humans/LifeCycleSystem';
import { mood } from '../psychology/EmotionSystem';
import type { MemoryManager } from '../memory/MemoryManager';

export interface BrainContext {
  situation: string;
  season: string;
  weather: string;
  population: number;
  settlementFood: number;
  nearbyNames: string[];
}

export class PromptBuilder {
  constructor(private memories: MemoryManager) {}

  buildSystemPrompt(): string {
    return [
      'You are the mind of one person in a living world simulation.',
      'You do NOT control the world. You only propose ONE action.',
      'Reply with a single JSON object and nothing else:',
      '{"action":{"type":"<action>","targetId":"<optional id>","durationDays":<0.05-2>,"reason":"<short>"},"emotionalState":{"fear":0-1,"stress":0-1,"curiosity":0-1},"memoryCandidates":[{"summary":"<what you learned>","importance":0-1}]}',
      'Allowed action types: idle, eat_from_stockpile, gather_food, gather_wood, gather_stone, drink, sleep, rest, socialize, court, bond, care_child, build, farm, hunt, explore, practice_skill, play, learn, migrate, teach, resolve_conflict.',
      'Rules: you cannot change your age, family, genetics, or world resources. You only know what is in this prompt.',
    ].join('\n');
  }

  buildUserPrompt(h: Human, ctx: BrainContext, nowDays: number): string {
    const p = h.personality;
    const mems = this.memories.retrieve(h, nowDays, 6);
    const lines = [
      `You are ${h.name}, a ${Math.floor(ageYears(h, nowDays))}-year-old ${h.sex} (${lifeStage(h, nowDays)}).`,
      `Personality: openness ${p.openness.toFixed(2)}, conscientiousness ${p.conscientiousness.toFixed(2)}, extraversion ${p.extraversion.toFixed(2)}, agreeableness ${p.agreeableness.toFixed(2)}, neuroticism ${p.neuroticism.toFixed(2)}, curiosity ${p.curiosity.toFixed(2)}.`,
      `Body: nutrition ${Math.round(h.nutrition)}, hydration ${Math.round(h.hydration)}, energy ${Math.round(h.energy)}, health ${Math.round(h.health)}${h.sick ? ` (sick: ${h.sickName})` : ''}.`,
      `Mood: ${mood(h).toFixed(0)}. Goals: ${h.goals.map((g) => g.text).join('; ') || 'none'}.`,
      `Situation: ${ctx.situation}. Season: ${ctx.season}, weather: ${ctx.weather}. People nearby: ${ctx.nearbyNames.join(', ') || 'none'}. Settlement food stores: ${Math.round(ctx.settlementFood)}. Population you know of: ${ctx.population}.`,
      `Your memories: ${mems.map((m) => `"${m.summary}"`).join(' | ') || 'none yet'}.`,
      'What do you do next? Reply with the JSON object only.',
    ];
    return lines.join('\n');
  }
}
