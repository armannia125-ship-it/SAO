/**
 * PROJECT GENESIS — entry point.
 * Wires the simulation, renderer, AI brains and UI together.
 * The world runs itself; the player only observes.
 */
import './ui/styles.css';
import { WorldManager } from './world/WorldManager';
import { SimulationManager } from './simulation/SimulationManager';
import { simulateOffline } from './simulation/OfflineSimulation';
import { SaveManager } from './storage/SaveManager';
import { SceneManager } from './rendering/SceneManager';
import { EnvironmentRenderer } from './rendering/EnvironmentRenderer';
import { CharacterRenderer } from './rendering/CharacterRenderer';
import { CameraController } from './rendering/CameraController';
import { HUD } from './ui/HUD';
import { CharacterPanel } from './ui/CharacterPanel';
import { ChroniclePanel } from './ui/ChroniclePanel';
import { SettingsPanel } from './ui/SettingsPanel';
import { MainMenu } from './ui/MainMenu';
import { CoarenaClient } from './ai/CoarenaClient';
import { RequestQueue } from './ai/RequestQueue';
import { CharacterBrain } from './ai/CharacterBrain';
import { PromptBuilder } from './ai/PromptBuilder';
import { ActionValidator } from './ai/ActionValidator';
import { DEFAULT_AI_SETTINGS, type AISettings } from './core/types';
import { toggleFullscreen, bindFullscreenButton } from './ui/Fullscreen';
import { Vector3, Viewport, Matrix } from '@babylonjs/core';

const app = document.getElementById('app')!;
const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
app.appendChild(canvas);

let seed = (Date.now() % 2147483647) || 42;
let world = new WorldManager(seed);
let saveManager = new SaveManager(world, seed);
let sceneManager: SceneManager | null = null;
let envRenderer: EnvironmentRenderer | null = null;
let charRenderer: CharacterRenderer | null = null;
let cameraCtl: CameraController | null = null;
let sim: SimulationManager | null = null;
let hud: HUD | null = null;
let charPanel: CharacterPanel | null = null;
let chronPanel: ChroniclePanel | null = null;
let settingsPanel: SettingsPanel | null = null;
let menu: MainMenu | null = null;
let selectedId: string | null = null;
let followingId: string | null = null;
let started = false;

const aiSettings: AISettings = { ...DEFAULT_AI_SETTINGS };
const storedKey = sessionStorage.getItem('genesis_api_key');
if (storedKey) {
  aiSettings.apiKey = storedKey;
  aiSettings.persistKey = true;
}
const coarena = new CoarenaClient(aiSettings);
const aiQueue = new RequestQueue(world.rng, aiSettings.maxRequestsPerMinute, 3);
const brain = new CharacterBrain({
  rng: world.rng,
  decision: world.decision,
  client: coarena,
  promptBuilder: new PromptBuilder(world.memories),
  validator: new ActionValidator(),
  queue: aiQueue,
  index: world.index,
  aiEnabled: aiSettings.enabled,
  aiFrequency: aiSettings.aiFrequency,
  isImportant: (h) => {
    if (h.id === selectedId) return true;
    const d2 = (h.position.x - world.cameraPos.x) ** 2 + (h.position.z - world.cameraPos.z) ** 2;
    return d2 < 3600;
  },
  onAiDecision: (h, action, reason) => {
    settingsPanel?.logAI(`${h.name} → ${action.type}${reason ? ` (${reason})` : ''}`);
  },
  onAiMemory: (h, summary, importance) => {
    world.memories.add(h, 'episodic', summary, importance, world.clock.absoluteDays);
  },
});
world.brain = {
  decide: (h, ctx, brainCtx, now) => brain.decide(h, ctx, brainCtx, now),
};

function applyAISettings(s: AISettings): void {
  Object.assign(aiSettings, s);
  coarena.updateSettings(aiSettings);
  aiQueue.setBudget(aiSettings.maxRequestsPerMinute, 3);
  (brain as unknown as { deps: { aiEnabled: boolean; aiFrequency: number } }).deps.aiEnabled = aiSettings.enabled;
  (brain as unknown as { deps: { aiEnabled: boolean; aiFrequency: number } }).deps.aiFrequency = aiSettings.aiFrequency;
  if (aiSettings.persistKey && aiSettings.apiKey) {
    sessionStorage.setItem('genesis_api_key', aiSettings.apiKey);
  } else {
    sessionStorage.removeItem('genesis_api_key');
  }
  hud?.setAIStatus(aiSettings.enabled ? 'on' : 'off', aiSettings.enabled ? `AI · ${aiSettings.model}` : 'AI off');
}

function buildScene(): void {
  sceneManager = new SceneManager(canvas, world.terrain);
  envRenderer = new EnvironmentRenderer(sceneManager.scene, world.terrain, world.ecosystem);
  charRenderer = new CharacterRenderer(sceneManager.scene);
  cameraCtl = new CameraController(sceneManager.camera, canvas);
  const s = world.settlementSys.settlement;
  envRenderer.ensureFire(s.position.x, s.position.z);
  sceneManager.render();
}

function buildUI(): void {
  hud = new HUD(app, world, (speed, paused) => {
    world.clock.speed = speed;
    world.clock.paused = paused;
  });
  charPanel = new CharacterPanel(app, world);
  chronPanel = new ChroniclePanel(app, world);
  settingsPanel = new SettingsPanel(app, {
    onQuality: (q) => sceneManager?.setQuality(q),
    onAISettings: applyAISettings,
    onTestConnection: async () => {
      const res = await coarena.testConnection();
      return { ok: res.ok, message: res.ok ? `model responded in ${Math.round(res.latencyMs)}ms` : res.error ?? 'failed' };
    },
    onExport: () => saveManager.exportJSON(),
    onImport: async (file) => {
      const ok = await saveManager.importJSON(file);
      if (ok) refreshAll();
      return ok;
    },
    onReset: async () => {
      await saveManager.deleteSave();
      location.reload();
    },
    onSaveNow: () => void saveManager.save(),
  }, aiQueue);
  settingsPanel.settings = { ...aiSettings };

  charPanel.onSelectHuman = (id) => selectHuman(id);
  charPanel.onFollow = (id) => {
    followingId = id;
    cameraCtl?.follow(id);
  };
  chronPanel.onSelectHuman = (id) => selectHuman(id);

  // Panel toggle buttons.
  const mkToggle = (id: string, label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.className = 'panel-toggle';
    b.id = id;
    b.textContent = label;
    b.addEventListener('click', fn);
    app.appendChild(b);
    return b;
  };
  mkToggle('toggle-left', '◀', () => charPanel?.toggle());
  mkToggle('toggle-right', '▶', () => chronPanel?.toggle());
  const settingsBtn = document.createElement('button');
  settingsBtn.className = 'panel-toggle';
  settingsBtn.style.right = '46px';
  settingsBtn.textContent = '⚙';
  settingsBtn.title = 'Settings';
  settingsBtn.setAttribute('aria-label', 'Toggle settings');
  settingsBtn.addEventListener('click', () => settingsPanel?.toggle());
  app.appendChild(settingsBtn);

  const fullscreenBtn = document.createElement('button');
  fullscreenBtn.className = 'panel-toggle';
  fullscreenBtn.id = 'toggle-fullscreen';
  fullscreenBtn.style.right = '78px';
  fullscreenBtn.textContent = '⛶';
  fullscreenBtn.setAttribute('aria-label', 'Toggle fullscreen');
  fullscreenBtn.addEventListener('click', () => void toggleFullscreen());
  bindFullscreenButton(fullscreenBtn);
  app.appendChild(fullscreenBtn);

  // Esc closes the settings panel (it has no other keyboard dismissal path).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') settingsPanel?.close();
  });

  // Selected-character quick card.
  const card = document.createElement('div');
  card.id = 'selected-card';
  card.className = 'hidden';
  app.appendChild(card);

  // World event toasts.
  world.bus.on('birth', (p: { child: { name: string } }) => hud?.toast(`👶 ${p.child.name} is born`, 'birth'));
  world.bus.on('death', (p: { human: { name: string }; cause: string }) => hud?.toast(`🪦 ${p.human.name} died (${p.cause})`, 'death'));
  world.bus.on('social', (p: { kind: string; a: { name: string }; b: { name: string } }) => {
    if (p.kind === 'partnership') hud?.toast(`💞 ${p.a.name} & ${p.b.name} are partners`);
    if (p.kind === 'friendship') hud?.toast(`🤝 ${p.a.name} & ${p.b.name} became friends`);
  });
  world.bus.on('building', (b: { kind: string }) => hud?.toast(`🏠 A ${b.kind} was completed`));
}

function selectHuman(id: string | null): void {
  selectedId = id;
  charPanel?.select(id);
  if (chronPanel) chronPanel.genealogyFocusId = id;
  const card = document.getElementById('selected-card');
  if (card) {
    if (!id) {
      card.classList.add('hidden');
    } else {
      const h = world.getHuman(id);
      if (h) {
        card.classList.remove('hidden');
        card.innerHTML = `
          <div class="name">${h.name}${h.alive ? '' : ' †'}</div>
          <div class="sub">${h.sex} · ${Math.floor((world.clock.absoluteDays - h.birthDay) / 365.2425)} yrs · ${h.activity}</div>
          <div class="btn-row"><button class="btn" id="card-follow">🎥 Follow</button><button class="btn" id="card-close">✕</button></div>
        `;
        card.querySelector('#card-follow')?.addEventListener('click', () => {
          followingId = id;
          cameraCtl?.follow(id);
        });
        card.querySelector('#card-close')?.addEventListener('click', () => selectHuman(null));
      }
    }
  }
}

function refreshAll(): void {
  hud?.update();
  charPanel?.update();
  chronPanel?.update();
}

function startSimulation(): void {
  if (started) return;
  started = true;
  sim = new SimulationManager(world, aiQueue);
  sim.onAutosave = () => {
    void saveManager.save();
  };
  window.addEventListener('beforeunload', () => {
    void saveManager.save();
  });

  // Click-to-select (distinguish from camera drag).
  let downX = 0;
  let downY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
    const rect = canvas.getBoundingClientRect();
    const id = charRenderer?.pick(e.clientX - rect.left, e.clientY - rect.top) ?? null;
    selectHuman(id);
  });

  let lastUI = 0;
  let lastFrame = performance.now();
  const loop = (nowMs: number) => {
    requestAnimationFrame(loop);
    const realDt = Math.min(0.1, (nowMs - lastFrame) / 1000);
    lastFrame = nowMs;
    sim!.update(nowMs);

    const now = world.clock.absoluteDays;
    const alive = world.aliveHumans();
    charRenderer!.sync(alive, now, (x, z) => world.terrain.heightAt(x, z), realDt);
    envRenderer!.syncBuildings(world.settlementSys.settlement.buildings);
    envRenderer!.tickFire(nowMs / 1000);
    sceneManager!.updateSky(world.clock, world.climate.weather);

    // Camera follow + LOD anchor.
    let followPos: Vector3 | null = null;
    if (followingId) {
      const h = world.getHuman(followingId);
      if (h && h.alive) followPos = charRenderer!.getAvatarPosition(followingId);
      else followingId = null;
    }
    cameraCtl!.update(realDt, followPos);
    world.cameraPos = { x: cameraCtl!.target.x, z: cameraCtl!.target.z };

    updateSpeechBubbles();

    if (nowMs - lastUI > 300) {
      lastUI = nowMs;
      hud!.update();
      charPanel!.update();
      chronPanel!.update();
      settingsPanel!.updateStats(aiQueue);
      // Keep selected card fresh.
      if (selectedId) selectHuman(selectedId);
    }
  };
  requestAnimationFrame(loop);
}

/* Speech bubbles projected from 3D. */
const bubblePool = new Map<string, { el: HTMLElement; until: number }>();
function updateSpeechBubbles(): void {
  if (!sceneManager || !charRenderer) return;
  const now = performance.now();
  const recent = world.dialogueFeed.slice(-6);
  const seen = new Set<string>();
  for (const line of recent) {
    if (now - (line.day * 1000) > 6000 && line.day < world.clock.absoluteDays - 0.01) {
      // dialogueFeed day is sim days; use a simple recency check below instead
    }
    const h = world.getHuman(line.speakerId);
    if (!h || !h.alive) continue;
    seen.add(line.speakerId);
    let bubble = bubblePool.get(line.speakerId);
    if (!bubble) {
      const el = document.createElement('div');
      el.className = 'speech';
      app.appendChild(el);
      bubble = { el, until: 0 };
      bubblePool.set(line.speakerId, bubble);
    }
    bubble.el.textContent = line.text;
    bubble.until = now + 4500;
    const pos = charRenderer.getAvatarPosition(line.speakerId);
    if (pos) {
      const projected = Vector3.Project(
        new Vector3(pos.x, pos.y + 2.4, pos.z),
        Matrix.IdentityReadOnly,
        sceneManager.scene.getTransformMatrix(),
        new Viewport(0, 0, sceneManager.engine.getRenderWidth(), sceneManager.engine.getRenderHeight()),
      );
      bubble.el.style.left = `${(projected.x / sceneManager.engine.getRenderWidth()) * window.innerWidth}px`;
      bubble.el.style.top = `${(projected.y / sceneManager.engine.getRenderHeight()) * window.innerHeight}px`;
      bubble.el.style.display = projected.z < 1 ? 'block' : 'none';
    }
  }
  for (const [id, bubble] of bubblePool) {
    if (!seen.has(id) || now > bubble.until) {
      bubble.el.style.display = 'none';
    }
  }
}

async function init(): Promise<void> {
  const hasSave = await saveManager.hasSave();
  menu = new MainMenu(app, hasSave);
  menu.onNewWorld = () => {
    seed = (Date.now() % 2147483647) || 42;
    world = new WorldManager(seed);
    saveManager = new SaveManager(world, seed);
    menu!.hide();
    buildScene();
    buildUI();
    startSimulation();
    hud?.toast('🌍 The First Dawn — four souls wake in an unknown valley');
  };
  menu.onContinue = async () => {
    const { elapsedRealMs } = await saveManager.load();
    menu!.hide();
    buildScene();
    buildUI();
    if (elapsedRealMs > 60_000) {
      const result = simulateOffline(world, elapsedRealMs);
      const years = (result.daysSimulated / 365.2425).toFixed(1);
      hud?.toast(`⏳ While you were away: ${years} years passed — ${result.births} births, ${result.deaths} deaths${result.truncated ? ' (catch-up capped)' : ''}`);
    }
    startSimulation();
    refreshAll();
  };
}

void init();

/* PWA: register the shell service worker (production only) so the game can
 * be installed and launched fullscreen with no browser chrome at all. */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* installability is a bonus — never break the game over it */
    });
  });
}
