/**
 * Character / Population / Settlement panels (spec §32).
 */
import type { WorldManager } from '../world/WorldManager';
import type { Human } from '../core/types';
import { ageYears, lifeStage } from '../humans/LifeCycleSystem';
import { mood } from '../psychology/EmotionSystem';
import { relatedness } from '../family/GenealogySystem';

export class CharacterPanel {
  private root: HTMLElement;
  private body: HTMLElement;
  private tab: 'character' | 'population' | 'settlement' = 'character';
  selectedId: string | null = null;
  onSelectHuman: (id: string | null) => void = () => {};
  onFollow: (id: string | null) => void = () => {};

  constructor(parent: HTMLElement, private world: WorldManager) {
    this.root = document.createElement('div');
    this.root.id = 'panel-left';
    this.root.className = 'panel';
    this.root.innerHTML = `
      <div class="panel-tabs">
        <button data-tab="character" class="active">Character</button>
        <button data-tab="population">Population</button>
        <button data-tab="settlement">Settlement</button>
      </div>
      <div class="panel-body"></div>
    `;
    parent.appendChild(this.root);
    this.body = this.root.querySelector('.panel-body')!;
    this.root.querySelectorAll('.panel-tabs button').forEach((b) => {
      b.addEventListener('click', () => {
        this.tab = (b as HTMLElement).dataset.tab as typeof this.tab;
        this.root.querySelectorAll('.panel-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        this.update();
      });
    });
  }

  select(id: string | null): void {
    this.selectedId = id;
    this.tab = 'character';
    this.update();
  }

  toggle(visible?: boolean): void {
    this.root.classList.toggle('hidden', visible !== undefined ? !visible : undefined);
    if (visible === undefined) this.root.classList.toggle('hidden');
  }

  update(): void {
    if (this.tab === 'character') this.renderCharacter();
    else if (this.tab === 'population') this.renderPopulation();
    else this.renderSettlement();
  }

  private bar(label: string, value: number, color: string): string {
    const v = Math.round(Math.max(0, Math.min(100, value)));
    return `<div class="bar-row"><span class="lbl">${label}</span><div class="bar"><div style="width:${v}%;background:${color}"></div></div><span class="val">${v}</span></div>`;
  }

  private renderCharacter(): void {
    const h = this.selectedId ? this.world.getHuman(this.selectedId) : undefined;
    if (!h) {
      this.body.innerHTML = `<div class="empty-note">Click a person in the world to inspect them.<br><br>Or open the Population tab to browse everyone.</div>`;
      return;
    }
    const now = this.world.clock.absoluteDays;
    const age = ageYears(h, now);
    const stage = lifeStage(h, now);
    const portrait = h.sex === 'male' ? '👨' : '👩';
    const dead = !h.alive;
    const partner = h.partnerId ? this.world.getHuman(h.partnerId) : undefined;
    const mother = h.motherId ? this.world.getHuman(h.motherId) : undefined;
    const father = h.fatherId ? this.world.getHuman(h.fatherId) : undefined;
    const children = h.childrenIds.map((id) => this.world.getHuman(id)).filter((c): c is Human => !!c);
    const rels = Object.values(h.relationships).sort((a, b) => b.affinity - a.affinity).slice(0, 8);
    const mems = [...h.memories].sort((a, b) => b.importance - a.importance).slice(0, 6);
    const topSkills = Object.entries(h.skills).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const chip = (id: string, name: string, isDead: boolean) =>
      `<span class="chip${isDead ? ' dead' : ''}" data-human="${id}">${name}</span>`;

    this.body.innerHTML = `
      <div class="char-head">
        <div class="char-portrait" style="background:linear-gradient(135deg, ${h.sex === 'male' ? '#2a4a6b' : '#6b2a4a'}, #1a2432)">${portrait}</div>
        <div>
          <div class="char-name">${h.name}${dead ? ' †' : ''}</div>
          <div class="char-sub">${h.sex} · ${age.toFixed(1)} yrs · ${stage} · Gen ${h.generation + 1}</div>
          <div class="char-sub">${dead ? `Died of ${h.causeOfDeath}` : `Doing: ${h.activity}${h.currentAction ? ` (${h.currentAction.type})` : ''}`}</div>
        </div>
      </div>
      <div class="btn-row">
        <button class="btn" id="btn-follow">${dead ? 'Follow (dead)' : '🎥 Follow'}</button>
        <button class="btn" id="btn-family">👪 Family</button>
      </div>
      <div class="section-title">Body</div>
      ${this.bar('Health', h.health, '#7dd87d')}
      ${this.bar('Nutrition', h.nutrition, '#ffb86b')}
      ${this.bar('Hydration', h.hydration, '#6fc3ff')}
      ${this.bar('Energy', h.energy, '#c792ea')}
      <div class="kv"><span class="k">Height / Weight</span><span>${Math.round(h.heightCm)} cm · ${h.weightKg.toFixed(1)} kg</span></div>
      <div class="kv"><span class="k">Appearance</span><span>${h.phenotype.hairColor} hair, ${h.phenotype.eyeColor} eyes</span></div>
      ${h.sick ? `<div class="kv"><span class="k">Illness</span><span>${h.sickName}</span></div>` : ''}
      ${h.pregnant ? `<div class="kv"><span class="k">Pregnancy</span><span>Trimester ${h.pregnant.trimester}</span></div>` : ''}
      <div class="section-title">Mood</div>
      <div class="kv"><span class="k">Overall mood</span><span>${mood(h).toFixed(0)}</span></div>
      ${this.bar('Happiness', h.emotions.happiness, '#ffd166')}
      ${this.bar('Loneliness', h.emotions.loneliness, '#8fa3b8')}
      ${this.bar('Anxiety', h.emotions.anxiety, '#ff9e6b')}
      <div class="section-title">Personality</div>
      <div class="kv"><span class="k">Openness</span><span>${h.personality.openness.toFixed(2)}</span></div>
      <div class="kv"><span class="k">Extraversion</span><span>${h.personality.extraversion.toFixed(2)}</span></div>
      <div class="kv"><span class="k">Agreeableness</span><span>${h.personality.agreeableness.toFixed(2)}</span></div>
      <div class="kv"><span class="k">Curiosity</span><span>${h.personality.curiosity.toFixed(2)}</span></div>
      <div class="kv"><span class="k">Empathy</span><span>${h.personality.empathy.toFixed(2)}</span></div>
      <div class="section-title">Goals</div>
      ${h.goals.length ? h.goals.map((g) => `<div class="goal-item">${g.text} <span style="color:var(--dim)">(${g.kind})</span></div>`).join('') : '<div class="empty-note">No active goals</div>'}
      <div class="section-title">Family</div>
      <div class="kv"><span class="k">Partner</span><span>${partner ? chip(partner.id, partner.name, !partner.alive) : '—'}</span></div>
      <div class="kv"><span class="k">Mother</span><span>${mother ? chip(mother.id, mother.name, !mother.alive) : '—'}</span></div>
      <div class="kv"><span class="k">Father</span><span>${father ? chip(father.id, father.name, !father.alive) : '—'}</span></div>
      <div class="kv"><span class="k">Children</span><span>${children.length ? children.map((c) => chip(c.id, c.name, !c.alive)).join(' ') : '—'}</span></div>
      <div class="section-title">Relationships</div>
      ${rels.length ? rels.map((r) => {
        const o = this.world.getHuman(r.otherId);
        if (!o) return '';
        const kin = relatedness(this.world.index, h.id, o.id);
        return `<div class="kv"><span class="k">${chip(o.id, o.name, !o.alive)} <span style="color:var(--dim)">${r.bond}</span></span><span>${r.affinity.toFixed(0)}${kin > 0.01 ? ` · kin ${kin.toFixed(2)}` : ''}</span></div>`;
      }).join('') : '<div class="empty-note">No relationships yet</div>'}
      <div class="section-title">Skills</div>
      ${topSkills.length ? topSkills.map(([k, v]) => this.bar(k, v, '#6fc3ff')).join('') : '<div class="empty-note">No skills yet</div>'}
      <div class="section-title">Memories</div>
      ${mems.length ? mems.map((m) => `<div class="mem-item">${m.summary}<div class="when">${m.kind} · Year ${Math.floor(m.day / 365.2425) + 1} · importance ${m.importance.toFixed(2)}</div></div>`).join('') : '<div class="empty-note">No memories yet</div>'}
    `;
    this.body.querySelectorAll('[data-human]').forEach((el) => {
      el.addEventListener('click', () => this.onSelectHuman((el as HTMLElement).dataset.human!));
    });
    this.body.querySelector('#btn-follow')?.addEventListener('click', () => this.onFollow(h.id));
    this.body.querySelector('#btn-family')?.addEventListener('click', () => {
      this.onSelectHuman(h.id);
      document.querySelector<HTMLElement>('#panel-right')?.classList.remove('hidden');
    });
  }

  private renderPopulation(): void {
    const now = this.world.clock.absoluteDays;
    const stats = this.world.populationStats(now);
    const all = [...this.world.humans.values()].sort((a, b) => a.birthDay - b.birthDay);
    this.body.innerHTML = `
      <div class="section-title">Population</div>
      <div class="kv"><span class="k">Alive</span><span>${stats.alive}</span></div>
      <div class="kv"><span class="k">Ever born</span><span>${stats.total}</span></div>
      <div class="kv"><span class="k">Births / Deaths</span><span>${stats.births} / ${stats.deaths}</span></div>
      <div class="kv"><span class="k">Average age</span><span>${stats.avgAge.toFixed(1)} yrs</span></div>
      <div class="section-title">Age structure</div>
      ${Object.entries(stats.byStage).map(([k, v]) => this.bar(k, (v / Math.max(1, stats.alive)) * 100, '#6fc3ff')).join('')}
      <div class="section-title">Everyone (${all.length})</div>
      ${all.map((h) => {
        const age = ageYears(h, now);
        return `<div class="kv"><span class="k"><span class="chip${!h.alive ? ' dead' : ''}" data-human="${h.id}">${h.name}</span></span><span>${h.alive ? age.toFixed(0) + ' yrs · Gen ' + (h.generation + 1) : '† ' + (h.causeOfDeath ?? '')}</span></div>`;
      }).join('')}
    `;
    this.body.querySelectorAll('[data-human]').forEach((el) => {
      el.addEventListener('click', () => this.onSelectHuman((el as HTMLElement).dataset.human!));
    });
  }

  private renderSettlement(): void {
    const s = this.world.settlementSys.settlement;
    const knowledge = this.world.knowledge.communityKnowledge([...this.world.humans.values()]);
    this.body.innerHTML = `
      <div class="section-title">${s.name} — ${s.kind}</div>
      <div class="kv"><span class="k">Food stores</span><span>${s.food.toFixed(1)}</span></div>
      <div class="kv"><span class="k">Wood</span><span>${s.wood.toFixed(1)}</span></div>
      <div class="kv"><span class="k">Stone</span><span>${s.stone.toFixed(1)}</span></div>
      <div class="kv"><span class="k">Seeds</span><span>${s.seeds.toFixed(1)}</span></div>
      <div class="kv"><span class="k">Leader</span><span>${s.leaderId ? this.world.getHuman(s.leaderId)?.name ?? '—' : 'none yet'}</span></div>
      <div class="section-title">Buildings (${s.buildings.length})</div>
      ${s.buildings.length ? s.buildings.map((b) => `<div class="kv"><span class="k">${b.kind}</span><span>${b.complete ? `done · durability ${Math.round(b.durability)}` : `building ${Math.round(b.progress * 100)}%`}</span></div>`).join('') : '<div class="empty-note">No buildings yet — people must gather wood and build.</div>'}
      <div class="section-title">Community knowledge</div>
      ${Object.entries(knowledge).map(([k, v]) => this.bar(k, v, '#7dd87d')).join('')}
      <div class="section-title">Culture</div>
      <div class="kv"><span class="k">Traditions</span><span>${this.world.culture.traditions.join(', ') || '—'}</span></div>
      <div class="kv"><span class="k">Vocabulary</span><span>${this.world.culture.vocabulary.length} words</span></div>
      <div class="section-title">Ecosystem</div>
      <div class="kv"><span class="k">Rabbits / Deer / Wolves</span><span>${Math.round(this.world.ecosystem.rabbits)} / ${Math.round(this.world.ecosystem.deer)} / ${Math.round(this.world.ecosystem.wolves)}</span></div>
    `;
  }
}
