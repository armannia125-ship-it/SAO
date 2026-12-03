/**
 * Settings (spec §27, §32): graphics, AI/Coarena, storage.
 * The API key is held in memory by default and never written to logs.
 */
import type { AISettings } from '../core/types';
import { DEFAULT_AI_SETTINGS } from '../core/types';
import type { CoarenaClient } from '../ai/CoarenaClient';
import type { RequestQueue } from '../ai/RequestQueue';

export interface SettingsCallbacks {
  onQuality: (q: 'low' | 'medium' | 'high') => void;
  onAISettings: (s: AISettings) => void;
  onTestConnection: () => Promise<{ ok: boolean; message: string }>;
  onExport: () => void;
  onImport: (file: File) => Promise<boolean>;
  onReset: () => void;
  onSaveNow: () => void;
}

export class SettingsPanel {
  private root: HTMLElement;
  private body: HTMLElement;
  settings: AISettings = { ...DEFAULT_AI_SETTINGS };
  private logLines: string[] = [];

  constructor(parent: HTMLElement, private cb: SettingsCallbacks, private queue: RequestQueue | null) {
    this.root = document.createElement('div');
    this.root.id = 'panel-settings';
    this.root.className = 'panel hidden';
    this.root.innerHTML = `<div class="panel-tabs"><button class="active">Settings</button><button class="panel-close" id="settings-close" title="Close (Esc)" aria-label="Close settings">✕</button></div><div class="panel-body"></div>`;
    parent.appendChild(this.root);
    this.body = this.root.querySelector('.panel-body')!;
    this.root.querySelector('#settings-close')?.addEventListener('click', () => this.close());
    this.render();
  }

  toggle(): void {
    this.root.classList.toggle('hidden');
  }

  open(): void {
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.root.classList.add('hidden');
  }

  isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  private log(msg: string): void {
    this.logLines.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    if (this.logLines.length > 60) this.logLines = this.logLines.slice(-60);
    const el = this.body.querySelector('#ai-log');
    if (el) el.textContent = this.logLines.join('\n');
  }

  private render(): void {
    const s = this.settings;
    this.body.innerHTML = `
      <div class="section-title">Graphics</div>
      <div class="setting-row">
        <label>Quality</label>
        <select id="set-quality">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high" selected>High</option>
        </select>
      </div>
      <div class="section-title">AI — Coarena</div>
      <div class="warn-box">
        ⚠️ Frontend-only security note: the API key lives in browser memory and can be
        extracted with devtools. Never hardcode a key in source. If Coarena blocks
        browser requests (CORS), you will need your own proxy — the app will not
        create one without your consent.
      </div>
      <div class="setting-check"><input type="checkbox" id="ai-enabled" ${s.enabled ? 'checked' : ''}><label for="ai-enabled">Enable AI brains (Coarena)</label></div>
      <div class="setting-row"><label>Provider</label><input type="text" id="ai-provider" value="${s.provider}"></div>
      <div class="setting-row"><label>Base URL</label><input type="text" id="ai-baseurl" value="${s.baseUrl}"></div>
      <div class="setting-row"><label>Model</label><input type="text" id="ai-model" value="${s.model}"></div>
      <div class="setting-row"><label>API Key (memory only by default)</label><input type="password" id="ai-key" value="${s.apiKey}" autocomplete="off"></div>
      <div class="setting-check"><input type="checkbox" id="ai-persist" ${s.persistKey ? 'checked' : ''}><label for="ai-persist">Persist key in sessionStorage</label></div>
      <div class="setting-row"><label>Temperature</label><input type="range" id="ai-temp" min="0" max="1.5" step="0.1" value="${s.temperature}"></div>
      <div class="setting-row"><label>Max requests / minute</label><input type="number" id="ai-rpm" min="1" max="60" value="${s.maxRequestsPerMinute}"></div>
      <div class="setting-row"><label>AI frequency (important decisions)</label><input type="range" id="ai-freq" min="0" max="1" step="0.1" value="${s.aiFrequency}"></div>
      <div class="btn-row">
        <button class="btn primary" id="ai-apply">Apply</button>
        <button class="btn" id="ai-test">Test connection</button>
      </div>
      <div class="section-title">AI activity</div>
      <div class="kv"><span class="k">Pending requests</span><span id="ai-pending">0</span></div>
      <div class="kv"><span class="k">Tokens used</span><span id="ai-tokens">0</span></div>
      <div class="log-box" id="ai-log">${this.logLines.join('\n') || 'No AI activity yet.'}</div>
      <div class="section-title">Storage</div>
      <div class="btn-row">
        <button class="btn" id="st-save">Save now</button>
        <button class="btn" id="st-export">Export JSON</button>
        <button class="btn" id="st-import">Import JSON</button>
        <input type="file" id="st-file" accept=".json" style="display:none">
        <button class="btn danger" id="st-reset">New world (erase)</button>
      </div>
      <div class="log-box" id="st-log">Worlds auto-save to IndexedDB every ~30 sim days and on exit.</div>
    `;

    const readSettings = (): AISettings => ({
      enabled: (this.body.querySelector('#ai-enabled') as HTMLInputElement).checked,
      provider: (this.body.querySelector('#ai-provider') as HTMLInputElement).value,
      baseUrl: (this.body.querySelector('#ai-baseurl') as HTMLInputElement).value,
      model: (this.body.querySelector('#ai-model') as HTMLInputElement).value,
      apiKey: (this.body.querySelector('#ai-key') as HTMLInputElement).value,
      persistKey: (this.body.querySelector('#ai-persist') as HTMLInputElement).checked,
      temperature: Number((this.body.querySelector('#ai-temp') as HTMLInputElement).value),
      maxRequestsPerMinute: Number((this.body.querySelector('#ai-rpm') as HTMLInputElement).value),
      aiFrequency: Number((this.body.querySelector('#ai-freq') as HTMLInputElement).value),
      contextLimit: s.contextLimit,
    });

    this.body.querySelector('#set-quality')?.addEventListener('change', (e) => {
      this.cb.onQuality((e.target as HTMLSelectElement).value as 'low' | 'medium' | 'high');
    });
    this.body.querySelector('#ai-apply')?.addEventListener('click', () => {
      this.settings = readSettings();
      this.cb.onAISettings(this.settings);
      this.log(`Settings applied. AI ${this.settings.enabled ? 'enabled' : 'disabled'}, model ${this.settings.model}.`);
    });
    this.body.querySelector('#ai-test')?.addEventListener('click', async () => {
      this.settings = readSettings();
      this.cb.onAISettings(this.settings);
      this.log('Testing connection…');
      const res = await this.cb.onTestConnection();
      this.log(res.ok ? `Connection OK: ${res.message}` : `Connection failed: ${res.message}`);
    });
    this.body.querySelector('#st-save')?.addEventListener('click', () => {
      this.cb.onSaveNow();
      const el = this.body.querySelector('#st-log');
      if (el) el.textContent = `Saved at ${new Date().toLocaleTimeString()}.`;
    });
    this.body.querySelector('#st-export')?.addEventListener('click', () => this.cb.onExport());
    this.body.querySelector('#st-import')?.addEventListener('click', () => {
      this.body.querySelector<HTMLInputElement>('#st-file')?.click();
    });
    this.body.querySelector('#st-file')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const ok = await this.cb.onImport(file);
      const el = this.body.querySelector('#st-log');
      if (el) el.textContent = ok ? 'Import successful. World restored.' : 'Import failed: invalid file.';
    });
    this.body.querySelector('#st-reset')?.addEventListener('click', () => {
      if (confirm('Erase the current world and start over? This cannot be undone.')) {
        this.cb.onReset();
      }
    });
  }

  updateStats(queue: RequestQueue | null): void {
    const pending = this.body.querySelector('#ai-pending');
    const tokens = this.body.querySelector('#ai-tokens');
    if (pending && queue) pending.textContent = String(queue.pending);
    if (tokens && queue) tokens.textContent = String(queue.totalTokens);
  }

  logAI(msg: string): void {
    this.log(msg);
  }
}

export type { CoarenaClient };
