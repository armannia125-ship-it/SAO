/**
 * Local dialogue (spec §13): simple conversations use this template system
 * (no API cost); only important/complex exchanges go to the AI brain.
 * Lines are age-, personality- and relationship-aware.
 */
import type { Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { lifeStage } from '../humans/LifeCycleSystem';

export type DialogueIntent =
  | 'greeting' | 'ask_help' | 'share_food' | 'comfort' | 'teach'
  | 'disagree' | 'apologize' | 'celebrate' | 'farewell' | 'story';

export interface DialogueLine {
  speakerId: string;
  text: string;
  intent: DialogueIntent;
}

const LINES: Record<DialogueIntent, string[]> = {
  greeting: [
    'Good to see you.', 'Hello, friend.', 'You are well today?',
    'I was hoping to find you here.', 'The day is kind to us.',
  ],
  ask_help: [
    'I could use your hands with this.', 'Will you help me?',
    'I cannot carry this alone.', 'I need you — please.',
  ],
  share_food: [
    'Take some. There is enough for both.', 'Eat with me.',
    'I found these near the river. Share them.', 'You look hungry. Here.',
  ],
  comfort: [
    'It will be alright. I am here.', 'Rest now. I will watch over you.',
    'You are not alone in this.', 'Breathe. We will get through it.',
  ],
  teach: [
    'Watch closely — this is how it is done.', 'When I was young, I learned it thus.',
    'The trick is patience. Try again.', 'See? The plant leans toward the light.',
  ],
  disagree: [
    'That is not the way. Think again.', 'You are wrong about this.',
    'We cannot waste what little we have.', 'I will not agree to that.',
  ],
  apologize: [
    'I am sorry. I spoke in anger.', 'Forgive me, friend.',
    'I was wrong. Let us start again.', 'I did not mean it that way.',
  ],
  celebrate: [
    'Today is a good day!', 'We did it. Truly, we did it.',
    'Look how far we have come.', 'Let us mark this moment.',
  ],
  farewell: [
    'Until we meet again.', 'Walk safely.', 'I will remember this day.',
  ],
  story: [
    'My grandmother told me of a river that ran silver...',
    'Once, the winter took everything. We survived by sharing.',
    'They say the hills remember every footstep.',
  ],
};

export class DialogueSystem {
  constructor(private rng: RNG) {}

  /** Generate a short exchange between two humans. */
  exchange(a: Human, b: Human, intent: DialogueIntent, nowDays: number): DialogueLine[] {
    const lines: DialogueLine[] = [];
    const stageA = lifeStage(a, nowDays);
    const stageB = lifeStage(b, nowDays);
    const pick = (arr: string[]) => this.rng.pick(arr)!;

    const speakerLine = (h: Human, stage: string, text: string): string => {
      // Children speak simply; the shy speak less.
      if (stage === 'infant') return '(babbles happily)';
      if (stage === 'toddler' || stage === 'child') return text.split(' ').slice(0, 4).join(' ') + '!';
      if (h.personality.extraversion < 0.3 && this.rng.chance(0.4)) return '... ' + text;
      return text;
    };

    lines.push({ speakerId: a.id, text: speakerLine(a, stageA, pick(LINES[intent])), intent });
    if (this.rng.chance(0.75)) {
      const replyIntent: DialogueIntent =
        intent === 'ask_help' ? 'greeting'
        : intent === 'disagree' ? (this.rng.chance(0.5) ? 'apologize' : 'disagree')
        : intent === 'comfort' ? 'greeting'
        : intent;
      lines.push({ speakerId: b.id, text: speakerLine(b, stageB, pick(LINES[replyIntent])), intent: replyIntent });
    }
    return lines;
  }

  /** Choose an intent from context (no AI needed for simple talk). */
  chooseIntent(a: Human, b: Human, nowDays: number): DialogueIntent {
    const ra = a.relationships[b.id];
    if (a.nutrition < 45 && b.nutrition > 60) return 'share_food';
    if (a.health < 50 || b.health < 50) return 'comfort';
    if (ra && ra.tension > 45) return this.rng.chance(0.5) ? 'apologize' : 'disagree';
    if (lifeStage(a, nowDays) === 'child' || lifeStage(b, nowDays) === 'child') return 'teach';
    if (a.emotions.happiness > 65) return 'celebrate';
    if (this.rng.chance(0.2)) return 'story';
    return 'greeting';
  }
}
