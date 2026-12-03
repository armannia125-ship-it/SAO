/**
 * Chronicle & Genealogy panels (spec §26, §32).
 */
import type { WorldManager } from '../world/WorldManager';
import { ancestors, descendants } from '../family/GenealogySystem';

export class ChroniclePanel {
  private root: HTMLElement;
  private body: HTMLElement;
  private tab: 'chronicle' | 'genealogy' = 'chronicle';
  private categoryFilter = '';
  private minImportance = 0;
  genealogyFocusId: string | null = null;
  onSelectHuman: (id: string | null) => void = () => {};

  constructor(parent: HTMLElement, private world: WorldManager) {
    this.root = document.createElement('div');
    this.root.id = 'panel-right';
    this.root.className = 'panel';
    this.root.innerHTML = `
      <div class="panel-tabs">
        <button data-tab="chronicle" class="active">Chronicle</button>
        <button data-tab="genealogy">Genealogy</button>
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

  toggle(visible?: boolean): void {
    if (visible === undefined) this.root.classList.toggle('hidden');
    else this.root.classList.toggle('hidden', !visible);
  }

  update(): void {
    if (this.tab === 'chronicle') this.renderChronicle();
    else this.renderGenealogy();
  }

  private renderChronicle(): void {
    const events = this.world.chronicle.filter({
      category: this.categoryFilter || undefined,
      minImportance: this.minImportance || undefined,
    }).slice().reverse();
    this.body.innerHTML = `
      <div class="chron-filters">
        <select id="chron-cat">
          <option value="">All events</option>
          ${['milestone', 'birth', 'death', 'social', 'civilization', 'nature', 'ai'].map((c) => `<option value="${c}"${this.categoryFilter === c ? ' selected' : ''}>${c}</option>`).join('')}
        </select>
        <select id="chron-imp">
          <option value="0">All importance</option>
          <option value="0.5"${this.minImportance === 0.5 ? ' selected' : ''}>Important+</option>
          <option value="0.8"${this.minImportance === 0.8 ? ' selected' : ''}>Major only</option>
        </select>
        <span style="color:var(--dim);font-size:11px">${events.length} events</span>
      </div>
      ${events.length ? events.map((e) => `
        <div class="event-item ${e.milestone ? 'milestone' : e.category}">
          <div class="event-title">${e.title}</div>
          <div class="event-desc">${e.description}</div>
          <div class="event-when">Year ${e.year + 1} · ${e.category}${e.actorIds.length ? ' · ' + e.actorIds.map((id) => this.world.getHuman(id)?.name ?? id).join(', ') : ''}</div>
        </div>`).join('') : '<div class="empty-note">No events yet. The world is young.</div>'}
    `;
    this.body.querySelector('#chron-cat')?.addEventListener('change', (e) => {
      this.categoryFilter = (e.target as HTMLSelectElement).value;
      this.update();
    });
    this.body.querySelector('#chron-imp')?.addEventListener('change', (e) => {
      this.minImportance = Number((e.target as HTMLSelectElement).value);
      this.update();
    });
  }

  private renderGenealogy(): void {
    const focus = this.genealogyFocusId ?? this.world.aliveHumans()[0]?.id ?? null;
    if (!focus) {
      this.body.innerHTML = '<div class="empty-note">No people yet.</div>';
      return;
    }
    const index = this.world.index;
    const anc = ancestors(index, focus, 3);
    const desc = descendants(index, focus, 3);
    const focusH = index.get(focus)!;

    // Simple layered layout: ancestors above, focus middle, descendants below.
    const nodeW = 110;
    const nodeH = 34;
    const rows: Array<Array<{ id: string; depth: number }>> = [];
    const byDepth = new Map<number, string[]>();
    for (const [id, d] of anc) {
      const arr = byDepth.get(-d) ?? [];
      arr.push(id);
      byDepth.set(-d, arr);
    }
    byDepth.set(0, [focus]);
    for (const [id, d] of desc) {
      const arr = byDepth.get(d) ?? [];
      arr.push(id);
      byDepth.set(d, arr);
    }
    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    const maxRow = Math.max(...depths.map((d) => byDepth.get(d)!.length));
    const W = Math.max(320, maxRow * (nodeW + 10));
    const H = depths.length * (nodeH + 26) + 20;
    const pos = new Map<string, { x: number; y: number }>();
    depths.forEach((d, ri) => {
      const row = byDepth.get(d)!;
      row.forEach((id, i) => {
        pos.set(id, { x: W / 2 + (i - (row.length - 1) / 2) * (nodeW + 10), y: 30 + ri * (nodeH + 26) });
      });
    });

    const links: string[] = [];
    const nodes: string[] = [];
    const drawNode = (id: string) => {
      const h = index.get(id);
      const p = pos.get(id)!;
      if (!h) return;
      const sel = id === focus;
      nodes.push(`
        <g class="gene-node${sel ? ' selected' : ''}" data-human="${id}" transform="translate(${p.x - nodeW / 2},${p.y - nodeH / 2})">
          <rect width="${nodeW}" height="${nodeH}" rx="6"></rect>
          <text x="${nodeW / 2}" y="14" text-anchor="middle">${h.name}${h.alive ? '' : ' †'}</text>
          <text x="${nodeW / 2}" y="27" text-anchor="middle" fill="#8fa3b8">Gen ${h.generation + 1} · ${h.sex === 'male' ? '♂' : '♀'}</text>
        </g>`);
      for (const childId of h.childrenIds) {
        const cp = pos.get(childId);
        if (!cp) continue;
        links.push(`<path class="gene-link" d="M ${p.x} ${p.y + nodeH / 2} C ${p.x} ${p.y + nodeH / 2 + 14}, ${cp.x} ${cp.y - nodeH / 2 - 14}, ${cp.x} ${cp.y - nodeH / 2}"/>`);
      }
    };
    for (const id of pos.keys()) drawNode(id);

    this.body.innerHTML = `
      <div class="kv"><span class="k">Focus</span><span>${focusH.name}</span></div>
      <div class="kv"><span class="k">Ancestors shown</span><span>${anc.size}</span></div>
      <div class="kv"><span class="k">Descendants shown</span><span>${desc.size}</span></div>
      <svg id="genealogy-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        ${links.join('')}
        ${nodes.join('')}
      </svg>
      <div class="empty-note">Click a name to refocus. Scroll to zoom (browser zoom).</div>
    `;
    this.body.querySelectorAll('[data-human]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.human!;
        this.genealogyFocusId = id;
        this.onSelectHuman(id);
        this.update();
      });
    });
  }
}
