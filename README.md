# PROJECT GENESIS — Living World & Civilization Simulation Engine

> A self-running digital world: four strangers wake in an unknown valley, struggle to survive,
> meet, trust and quarrel, form families, have children — and their descendants inherit the world
> they build. Inspired conceptually by the *Underworld* of *SAO: Alicization*, but with fully
> original names, assets, story and code.

**Time law (non-negotiable, enforced everywhere):**

```
1 real hour = 10 simulation years
const SIMULATION_YEARS_PER_REAL_HOUR = 10;
const SIMULATION_DAYS_PER_REAL_SECOND = (10 * 365.2425) / 3600;  // ≈ 1.014 sim days / real second
const SIMULATION_DAYS_PER_REAL_MINUTE = SIMULATION_DAYS_PER_REAL_SECOND * 60;
```

| Real time | World time |
|---|---|
| 1 second | 1.014 days |
| 1 minute | 60.87 days |
| 1 hour | 10 years |
| 24 hours | 240 years |

All systems — age, pregnancy, growth, illness, plants, animals, seasons, construction, technology —
read the **one and only WorldClock** (`src/core/WorldClock.ts`). Age is continuous
(`birthTime → currentAgeDays`), never a per-frame integer counter.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173 (bound to 0.0.0.0)
npm test           # 45 behavioural tests (time law, genetics, kinship, life cycle, …)
npm run build      # tsc --noEmit && vite build  → static bundle in dist/
npm run preview    # serve the production build on 0.0.0.0:5173
```

Click **New World**. You are an *observer*: you do not command the four founders. You watch the valley live.

### Running truly fullscreen (no browser chrome at all)

PROJECT GENESIS ships as an installable PWA and supports the Fullscreen API:

- **Desktop (Chrome/Edge)**: press `F11`, or click the `⛶` button in the top-right HUD / main menu.
  This hides the tab strip, address bar and bookmarks — only the world remains. Install it via
  `⋮ → Cast, save, and share → Install PROJECT GENESIS` (Chrome) for a permanent chromeless window.
- **Android (Chrome)**: `⋮ → Add to Home screen` → open from the icon for a fullscreen standalone app.
- **iPhone/iPad (Safari)**: `Share → Add to Home Screen`. Opening from the home-screen icon starts the
  game in a standalone window with no Safari chrome (iOS blocks the Fullscreen API for arbitrary
  elements, so "Add to Home Screen" is the supported chromeless route there — the `⛶` button may
  silently do nothing on iPhone).
- The production build registers a small service worker (`public/sw.js`) that caches the app shell,
  so installed instances launch offline. It only runs in production builds.

**Live hosting:** the repo auto-deploys to GitHub Pages on every push to `main`
(`.github/workflows/deploy-pages.yml`). See https://armannia125-ship-it.github.io/SAO/

## The four founders

Two men and two women (ages 24 / 22 / 23 / 21 — configurable in `WorldManager`), healthy adults,
**not related, not married**. Each has an independent Big-Five personality, behavioural/cognitive
traits, appearance (genetic), memories, skills, goals and a private history. Relationships —
including romance — can only emerge from proximity, interaction, trust and choice.

## What you can do as an observer

- **Camera**: drag to orbit, wheel to zoom, `WASD`/arrows to pan (`Shift` = faster), click any person to select them.
- **Follow**: select a character → 🎥 Follow (the camera tracks them, even a newborn into adulthood).
- **Panels**: character sheet (name/age/sex/health/family/skills/personality/goals/memories),
  world chronicle (filterable history), genealogy tree, population statistics, settings.
- **Speed**: Pause / 1× / 2× / 5× / 10×. Pause stops every clock-driven system; changing speed never jumps ages or births.
- **Settings**: Coarena AI provider/URL/model/key, test connection, AI budget, request queue/history,
  token usage, graphics quality, simulation speed, IndexedDB save slots, **Export / Import JSON**, wipe save.

## Architecture

```
src/
  core/         RNG (deterministic, seeded) · WorldClock (time law) · EventScheduler (DES + ordering) · EventBus · types
  world/        WorldManager (single owner of world state) · Terrain (procedural heightfield) · ClimateSystem · Ecosystem
  humans/       GeneticsSystem (genotype→phenotype, polygenic, inbreeding risk) · LifeCycleSystem · BiologySystem · ReproductionSystem
  family/       FamilySystem (childcare, deficit) · GenealogySystem (kinship, kinship blocks)
  psychology/   PersonalitySystem · EmotionSystem · NeedsSystem · GoalSystem · DecisionSystem (utility AI, Local Autonomous Brain)
  social/       SocialSystem (meeting/friendship/trust/conflict/romance) · DialogueSystem (causal, typed dialogue)
  memory/       MemoryManager (episodic/semantic/social/family/emotional + consolidation)
  civilization/ SettlementSystem (camp→village→town, buildings, costs, durability) · AgricultureSystem · CultureSystem · KnowledgeSystem
  history/      WorldChronicle (permanent, filterable) · milestones
  simulation/   SimulationManager (real-elapsed time, never FPS) · OfflineSimulation (fast-forward, 150y cap)
  ai/           CoarenaClient · RequestQueue (priority, cooldown, budget) · PromptBuilder · ActionValidator · CharacterBrain (3-tier)
  storage/      IndexedDBManager · SaveManager (autosave, versioning, export/import)
  rendering/    SceneManager (terrain/water/day-night/weather/stars) · EnvironmentRenderer (instanced trees/rocks/bushes/buildings/fire) · CharacterRenderer (procedural, age-scaled avatars, LOD) · CameraController
  ui/           HUD · CharacterPanel · ChroniclePanel (history + genealogy) · SettingsPanel · MainMenu
  main.ts       Observer wiring: menu → scene → HUD → click-to-select → speech bubbles → autosave
```

**One source of truth.** `WorldManager` owns all state. `SimulationManager` advances the clock from
real elapsed wall time (`performance.now`), never from FPS. Multi-scale LOD: near humans simulate fully;
far ones tick at reduced frequency. Dead humans keep identity/relationships/memories as readable records —
no active brain.

## Cause and effect — what is real in this build

- **Survival is causal.** Food comes from berry patches (finite, regrow) or farms; it does not appear.
  Foragers eat part of the harvest and **carry the rest to the shared stockpile**; that stockpile feeds the
  settlement and dependent children. Stored food slowly spoils. Thirst/hunger/exhaustion deplete continuously;
  death always has a cause (starvation, dehydration, illness, old age, winter exposure, exhaustion).
- **Births are earned.** Only consenting adults, non-kin (r ≥ 0.25 blocked absolutely), in relationship, with
  nutrition/health thresholds. Pregnancies last 273 WorldClock days (~4.5 real minutes at 1×). Children are
  carried by parents; toddlers cannot forage; carers draw the shared stockpile or feed infants from their own body.
- **Death → grief → chronicle.** Every birth/death/partnership/milestone lands in the permanent World Chronicle,
  filterable by type/year/family.
- **Civilisation emerges.** People gather wood/stone, raise shelters, storage, farms and wells; settlements
  promote camp → village → town by *real conditions* (population, completed buildings), never by a timer.
  Farming is learned from foraging observation, then practiced, planted and harvested (75-day crops).
- **Genetics is honest.** Polygenic inheritance + environment; no personality traits are read from genes.
  Four founders *cannot* sustain a healthy gene pool — close-kin blocks stop reproduction as kinship spreads.
  This is not a bug; it is the spec's own alarm (§8.2) wired into the engine.

## Engineering honesty (read this)

- **This is a simulation, not a society of conscious beings.** The characters exhibit believable emergent
  behaviour; they do not have human subjective experience. The Coarena model has no biology and no feelings —
  it proposes actions; **the world engine validates and executes everything**.
- **Frontend-only means the world does not run while the tab is closed.** On return, elapsed wall time is
  converted to sim days and processed with fast-forward/analytic steps (`OfflineSimulation`), never by replaying
  millions of frames. Deterministic results are produced only where the engine has enough state; anything else
  is estimated and marked as such — never fabricated.
- **Coarena in a browser is not secret.** The API key lives in `sessionStorage` (never in source, never in logs);
  it is extractable by anyone with DevTools — the settings panel warns about this. If Coarena blocks direct
  browser calls (CORS/quota/rate-limit), you will see it in the error log panel; no backend proxy is created
  without your explicit permission. **The world keeps running without the API** — every decision system has a
  deterministic local fallback brain; AI failures degrade gracefully.
- **Not thousands of API-calling agents.** Three brain tiers (Active Cognitive near camera → Local Autonomous →
  Background Population), event-driven invocation, priority queue, per-minute budget, context compression.
- **Founder gene pool.** With four unrelated founders and no gene flow, inbreeding blocks *will* eventually stop
  new births — typically after a few dozen gen-2/gen-3 births. The spec's remedy is **discoverable distant
  societies** (§25) via exploration/migration; that system is designed but **not yet implemented** — see roadmap.
- **Physics scale.** Terrain height, water flow, movement cost and collision exist; there is no fluid dynamics or
  structural erosion — deliberately, for browser performance. Climate is seasonal with drifting memory, not
  per-frame noise.

## Verified dynamics (headless runs, seeded)

Long-run simulations (deterministic seeds) show: founders pair → first shelter/storage/farm raised →
First Friendship/First Family/First Birth milestones → multiple gen-2 partnerships once loneliness drives
courtship → gen-3 born from several lineages → village promotion at real population/building thresholds →
harvest festivals → by year ~50 the founder lineages age out unless gene flow arrives.
Run `npx vite-node` on a scratch script that ticks `WorldManager` for any number of sim years to reproduce.

## Tests (§36)

`npm test` → **45 / 45 passing**: Time law (1h=10y, FPS-independence, pause, speed changes),
genetics (inheritance, dominance, mutation, phenotype), genealogy (kinship, relatedness, inbreeding),
reproduction (adults-only, consent, kinship block, 273-day pregnancy, timed birth), biology (needs,
illnesses, death with cause), decision system (survival override, goal bias, AI validation/fallback),
chronicle (permanent, filterable history), persistence (IndexedDB save/load, export/import, offline catch-up).

## Roadmap / not yet implemented (honestly)

Phase 8 items are designed but partial: Regional/Background LOD tiers beyond the current cadence LOD,
**distant societies & contact migration** (the specified cure for the founder gene pool), animal herd simulation
beyond quarry patches, full economy (jobs, trade, currency, debt), political institutions, language/dialect drift,
technology tree gates, construction of paths/bridges/walls, Web Worker offloading of the tick loop.
Each is isolated behind module boundaries so they can land without rewriting the core.

## Controls summary

| Input | Effect |
|---|---|
| Drag / wheel / WASD+Shift | orbit / zoom / pan the observer camera |
| Click a person | select → character panel; 🎥 Follow to track |
| ⏸ 1× 2× 5× 10× | simulation speed (Pause freezes all clock-driven systems) |
| Esc / panels | history, genealogy, settings, save/export |

## Credits & license

Original work, 2026. Babylon.js (Apache-2.0), Vite, TypeScript, Vitest. Inspired by the *idea* of a sealed
simulated world; **not affiliated with Bandai Namco, Reki Kawahara, or the SAO franchise.**
