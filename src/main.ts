import './style.css';
import {
  MAPS,
  TOTAL_WAVES,
  TURRETS,
  buildTurret,
  createInitialState,
  getBuildError,
  getMapById,
  getWaveDefinition,
  startWave,
  updateGame,
} from './game';
import type { Cell, Difficulty, EnemyKind, GameEvent, GameState, TurretKind } from './game';
import { Battlefield } from './scene';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App root not found');

const difficultyLabels: Record<Difficulty, string> = {
  easy: 'EASY',
  medium: 'MEDIUM',
  hard: 'HARD',
  extreme: 'EXTREME',
};

const difficultyColors: Record<Difficulty, string> = {
  easy: '#55e6d4',
  medium: '#ffbf69',
  hard: '#ff6b7f',
  extreme: '#b39dff',
};

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-block">
        <div class="brand-sigil">D<span>//</span>S</div>
        <div>
          <div class="eyebrow">TACTICAL DEFENSE NETWORK</div>
          <h1>DEFCON <span>SLIME</span></h1>
        </div>
      </div>
      <div class="top-stats">
        <div class="stat stat-core">
          <span class="stat-label">CORE INTEGRITY</span>
          <div class="stat-value"><strong id="lives-value">20</strong><span id="lives-max">/ 20</span></div>
          <div class="mini-bar"><i id="lives-bar"></i></div>
        </div>
        <div class="stat">
          <span class="stat-label">AVAILABLE CREDITS</span>
          <div class="stat-value"><strong id="credits-value">260</strong><span>CR</span></div>
        </div>
        <div class="stat">
          <span class="stat-label">CURRENT WAVE</span>
          <div class="stat-value"><strong id="wave-value">00</strong><span>/ 08</span></div>
        </div>
        <div class="stat">
          <span class="stat-label">COMBAT SCORE</span>
          <div class="stat-value"><strong id="score-value">0</strong><span>PTS</span></div>
        </div>
      </div>
      <div class="top-controls">
        <span class="system-status"><i></i> SYSTEM ONLINE</span>
        <button class="icon-button" id="pause-button" aria-label="Pause simulation" title="Pause (P)">Ⅱ</button>
        <button class="icon-button" id="restart-button" aria-label="Restart simulation" title="Restart (R)">↻</button>
      </div>
    </header>

    <main class="main-layout">
      <section class="battlefield-panel" aria-label="Tower defense battlefield">
        <div class="scene-wrap" id="scene-wrap"></div>
        <div class="scene-vignette"></div>
        <div class="scene-header">
          <span class="section-code" id="map-label">SECTOR 07 <b>/</b> LIVE FEED</span>
          <span class="phase-label" id="phase-label">STANDBY</span>
        </div>
        <div class="scene-coordinate" id="coordinate-label">GRID --.--</div>
        <div class="announcement" id="announcement">
          <span id="announcement-kicker">DEFENSE NETWORK</span>
          <strong id="announcement-title">AWAITING DEPLOYMENT</strong>
          <span id="announcement-subtitle">Build your defense grid before the first incursion.</span>
        </div>
        <div class="pause-overlay hidden" id="pause-overlay">
          <span>SIMULATION PAUSED</span>
          <small>Press P or use the pause control to resume</small>
        </div>
        <div class="scene-footer">
          <div class="placement-hint"><span class="crosshair-icon">⌖</span><span id="placement-hint">Select a turret, then click a grid cell to deploy.</span></div>
          <div class="key-hints"><span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> SELECT</span><span><kbd>SPACE</kbd> WAVE</span><span><kbd>P</kbd> PAUSE</span></div>
        </div>
      </section>

      <aside class="command-panel">
        <div class="panel-topline"><span>COMMAND / 01</span><span class="linked-label"><i></i> LINKED</span></div>

        <section class="map-section">
          <div class="section-heading"><span>00</span><h2>SELECT SECTOR</h2><i></i></div>
          <div class="map-list" id="map-list"></div>
          <div class="map-info" id="map-info"></div>
        </section>

        <section class="core-panel">
          <div class="core-panel-heading"><span class="section-code">CORE STATUS</span><strong id="core-percent">100%</strong></div>
          <div class="core-track"><i id="core-bar"></i></div>
          <div class="core-panel-footer"><span id="core-status-text">ALL SYSTEMS NOMINAL</span><span class="core-glyph">⬡</span></div>
        </section>

        <section class="turret-section">
          <div class="section-heading"><span>01</span><h2>DEPLOY TURRET</h2><i></i></div>
          <div class="turret-list" id="turret-list">
            <button class="turret-card selected" data-turret="pulse" aria-pressed="true">
              <span class="turret-icon pulse-icon"><i></i></span>
              <span class="turret-card-copy"><strong>PULSE</strong><small>Rapid / single target</small></span>
              <span class="turret-cost">60 <i>CR</i></span>
              <span class="turret-key">1</span>
            </button>
            <button class="turret-card" data-turret="mortar" aria-pressed="false">
              <span class="turret-icon mortar-icon"><i></i></span>
              <span class="turret-card-copy"><strong>MORTAR</strong><small>Heavy / area damage</small></span>
              <span class="turret-cost">110 <i>CR</i></span>
              <span class="turret-key">2</span>
            </button>
            <button class="turret-card" data-turret="cryo" aria-pressed="false">
              <span class="turret-icon cryo-icon"><i></i></span>
              <span class="turret-card-copy"><strong>CRYO</strong><small>Control / slow field</small></span>
              <span class="turret-cost">85 <i>CR</i></span>
              <span class="turret-key">3</span>
            </button>
          </div>
        </section>

        <section class="selected-panel" id="selected-panel"></section>

        <section class="wave-section">
          <div class="section-heading"><span>02</span><h2>WAVE CONTROL</h2><i></i></div>
          <div class="wave-readout">
            <div><span id="wave-kicker">NEXT INCURSION</span><strong id="wave-name">First contact</strong></div>
            <span class="hostile-count" id="wave-count">08 HOSTILES</span>
          </div>
          <div class="wave-tags" id="wave-tags"></div>
          <button class="primary-button" id="start-wave-button"><span id="start-wave-label">INITIALIZE WAVE</span><b>→</b></button>
          <div class="wave-progress hidden" id="wave-progress">
            <div class="progress-track"><i id="wave-progress-bar"></i></div>
            <span id="wave-progress-label">0 HOSTILES REMAINING</span>
          </div>
        </section>

        <div class="panel-bottom">
          <span>DEFENSE PROTOCOL</span>
          <strong>HOLD THE LINE.</strong>
          <p>Slimes that reach the core damage integrity. Destroy them to recover credits.</p>
        </div>
      </aside>
    </main>

    <div class="toast" id="toast" role="status"></div>
    <div class="modal hidden" id="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-card">
        <div class="modal-kicker" id="modal-kicker">SIMULATION COMPLETE</div>
        <h2 id="modal-title">SECTOR SECURE</h2>
        <p id="modal-copy">The slime incursion has been repelled.</p>
        <div class="modal-score"><span>FINAL SCORE</span><strong id="modal-score-value">0</strong></div>
        <button class="primary-button" id="modal-restart"><span>REINITIALIZE SIMULATION</span><b>↻</b></button>
      </div>
    </div>
  </div>
`;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element: ${id}`);
  return found as T;
}

const sceneWrap = element<HTMLDivElement>('scene-wrap');
const livesValue = element<HTMLElement>('lives-value');
const livesMax = element<HTMLElement>('lives-max');
const livesBar = element<HTMLElement>('lives-bar');
const creditsValue = element<HTMLElement>('credits-value');
const waveValue = element<HTMLElement>('wave-value');
const scoreValue = element<HTMLElement>('score-value');
const corePercent = element<HTMLElement>('core-percent');
const coreBar = element<HTMLElement>('core-bar');
const coreStatusText = element<HTMLElement>('core-status-text');
const phaseLabel = element<HTMLElement>('phase-label');
const mapLabel = element<HTMLElement>('map-label');
const coordinateLabel = element<HTMLElement>('coordinate-label');
const placementHint = element<HTMLElement>('placement-hint');
const selectedPanel = element<HTMLElement>('selected-panel');
const waveKicker = element<HTMLElement>('wave-kicker');
const waveName = element<HTMLElement>('wave-name');
const waveCount = element<HTMLElement>('wave-count');
const waveTags = element<HTMLElement>('wave-tags');
const startWaveButton = element<HTMLButtonElement>('start-wave-button');
const startWaveLabel = element<HTMLElement>('start-wave-label');
const waveProgress = element<HTMLElement>('wave-progress');
const waveProgressBar = element<HTMLElement>('wave-progress-bar');
const waveProgressLabel = element<HTMLElement>('wave-progress-label');
const pauseButton = element<HTMLButtonElement>('pause-button');
const pauseOverlay = element<HTMLElement>('pause-overlay');
const toast = element<HTMLElement>('toast');
const modal = element<HTMLElement>('modal');
const modalKicker = element<HTMLElement>('modal-kicker');
const modalTitle = element<HTMLElement>('modal-title');
const modalCopy = element<HTMLElement>('modal-copy');
const modalScoreValue = element<HTMLElement>('modal-score-value');
const announcement = element<HTMLElement>('announcement');
const announcementKicker = element<HTMLElement>('announcement-kicker');
const announcementTitle = element<HTMLElement>('announcement-title');
const announcementSubtitle = element<HTMLElement>('announcement-subtitle');
const mapList = element<HTMLElement>('map-list');
const mapInfo = element<HTMLElement>('map-info');
const turretButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-turret]'));

let state: GameState = createInitialState();
let selectedKind: TurretKind = 'pulse';
let paused = false;
let previousTime = performance.now();
let lastHudUpdate = 0;
let lastRenderedCredits = -1;
let toastTimer: number | undefined;
let announcementTimer: number | undefined;

const battlefield = new Battlefield(sceneWrap, {
  onCellClick: handleCellClick,
  onHover: handleHover,
});

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function showToast(message: string): void {
  toast.textContent = message;
  toast.classList.add('visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2400);
}

function announce(kicker: string, title: string, subtitle: string): void {
  announcementKicker.textContent = kicker;
  announcementTitle.textContent = title;
  announcementSubtitle.textContent = subtitle;
  announcement.classList.add('visible');
  if (announcementTimer !== undefined) window.clearTimeout(announcementTimer);
  announcementTimer = window.setTimeout(() => announcement.classList.remove('visible'), 3200);
}

function renderMapList(): void {
  mapList.innerHTML = MAPS.map((map) => {
    const isSelected = map.id === state.mapId;
    const color = difficultyColors[map.difficulty];
    return `
      <button class="map-card ${isSelected ? 'selected' : ''}" data-map="${map.id}" aria-pressed="${isSelected}">
        <span class="map-card-dot" style="--map-color: ${color}"></span>
        <span class="map-card-copy">
          <strong>${map.name}</strong>
          <small style="color: ${color}">${difficultyLabels[map.difficulty]}</small>
        </span>
        <span class="map-card-stats">${map.startingLives} HP · ${map.startingCredits} CR</span>
      </button>
    `;
  }).join('');

  for (const button of mapList.querySelectorAll<HTMLButtonElement>('[data-map]')) {
    button.addEventListener('click', () => selectMap(button.dataset.map!));
  }
}

function renderMapInfo(): void {
  const map = getMapById(state.mapId);
  const color = difficultyColors[map.difficulty];
  mapInfo.innerHTML = `
    <p class="map-description">${map.description}</p>
    <div class="map-meta">
      <span style="color: ${color}">${difficultyLabels[map.difficulty]}</span>
      <span>${map.gridCols}×${map.gridRows} GRID</span>
      <span>${map.pathCells.length} PATH CELLS</span>
      <span>${map.blockedCells.length} OBSTACLES</span>
    </div>
  `;
  mapLabel.innerHTML = `${map.name.toUpperCase()} <b>/</b> LIVE FEED`;
}

function selectMap(mapId: string): void {
  if (mapId === state.mapId) return;
  if (state.phase === 'running') {
    showToast('Cannot switch maps during an active wave');
    return;
  }
  state = createInitialState(mapId);
  paused = false;
  modal.classList.add('hidden');
  battlefield.reset();
  battlefield.setMap(mapId);
  selectTurret('pulse');
  renderMapList();
  renderMapInfo();
  updateHud(true);
  const map = getMapById(mapId);
  announce('SECTOR SELECTED', map.name.toUpperCase(), map.description);
  showToast(`Switched to ${map.name}`);
}

function handleHover(cell: Cell | null): void {
  coordinateLabel.textContent = cell ? `GRID ${pad(cell.x + 1)}.${pad(cell.y + 1)}` : 'GRID --.--';
  if (!cell) {
    placementHint.textContent = 'Select a turret, then click a grid cell to deploy.';
    placementHint.classList.remove('invalid');
    return;
  }
  const error = getBuildError(state, selectedKind, cell);
  placementHint.textContent = error ?? `Click to deploy ${TURRETS[selectedKind].name} · ${TURRETS[selectedKind].cost} CR`;
  placementHint.classList.toggle('invalid', Boolean(error));
}

function handleCellClick(cell: Cell): void {
  const result = buildTurret(state, selectedKind, cell);
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  battlefield.refreshHover();
  showToast(`${TURRETS[selectedKind].name} deployed · −${TURRETS[selectedKind].cost} CR`);
  updateHud(true);
}

function selectTurret(kind: TurretKind): void {
  selectedKind = kind;
  battlefield.setSelectedKind(kind);
  for (const button of turretButtons) {
    const isSelected = button.dataset.turret === kind;
    button.classList.toggle('selected', isSelected);
    button.setAttribute('aria-pressed', String(isSelected));
  }
  renderSelectedPanel();
}

function renderSelectedPanel(): void {
  const definition = TURRETS[selectedKind];
  const affordability = state.credits >= definition.cost ? 'READY TO DEPLOY' : 'INSUFFICIENT CREDITS';
  selectedPanel.innerHTML = `
    <div class="selected-panel-top"><span class="selected-dot" style="--turret-color: ${definition.color}"></span><span>SELECTED UNIT</span><strong style="color: ${definition.color}">${affordability}</strong></div>
    <div class="selected-name">${definition.name}<span>${definition.role}</span></div>
    <p>${definition.description}</p>
    <div class="turret-stats">
      <div><span>DAMAGE</span><strong>${definition.damage}</strong></div>
      <div><span>RANGE</span><strong>${definition.range.toFixed(1)}</strong></div>
      <div><span>RATE</span><strong>${definition.cooldown.toFixed(2)}s</strong></div>
    </div>
  `;
}

function enemyLabel(kind: EnemyKind): string {
  const labels: Record<EnemyKind, string> = { slime: 'SLIME', runner: 'RUNNER', tank: 'TANK', boss: 'BOSS' };
  return labels[kind];
}

function updateWavePanel(): void {
  const definitionWave = state.phase === 'running' || state.phase === 'lost'
    ? Math.max(1, state.wave)
    : Math.min(TOTAL_WAVES, state.wave + 1);
  const definition = getWaveDefinition(definitionWave);
  waveKicker.textContent = state.phase === 'running' ? 'ACTIVE INCURSION' : state.phase === 'lost' ? 'INCURSION FAILED' : 'NEXT INCURSION';
  waveName.textContent = definition.name;
  waveCount.textContent = `${pad(definition.count)} HOSTILES`;
  const uniqueKinds = Array.from(new Set(definition.kinds));
  waveTags.innerHTML = uniqueKinds.map((kind) => `<span class="enemy-tag ${kind}">${enemyLabel(kind)}</span>`).join('');
  const running = state.phase === 'running';
  waveProgress.classList.toggle('hidden', !running);
  if (running) {
    const remaining = state.spawnRemaining + state.enemies.length;
    const cleared = Math.max(0, definition.count - remaining);
    waveProgressBar.style.width = `${(cleared / definition.count) * 100}%`;
    waveProgressLabel.textContent = `${remaining} HOSTILES REMAINING`;
  }
}

function updateHud(force = false): void {
  const map = getMapById(state.mapId);
  const integrity = Math.max(0, state.lives / map.startingLives);
  livesValue.textContent = String(state.lives);
  livesMax.textContent = `/ ${map.startingLives}`;
  livesBar.style.width = `${integrity * 100}%`;
  livesBar.classList.toggle('low', integrity <= 0.3);
  creditsValue.textContent = String(state.credits);
  waveValue.textContent = pad(state.wave);
  scoreValue.textContent = state.score.toLocaleString('en-US');
  corePercent.textContent = `${Math.round(integrity * 100)}%`;
  coreBar.style.width = `${integrity * 100}%`;
  coreBar.classList.toggle('low', integrity <= 0.3);
  coreStatusText.textContent = integrity > 0.65 ? 'ALL SYSTEMS NOMINAL' : integrity > 0.3 ? 'CORE STRAIN DETECTED' : 'CRITICAL INTEGRITY';
  phaseLabel.textContent = paused ? 'PAUSED' : state.phase === 'running' ? 'ENGAGED' : state.phase === 'won' ? 'SECURE' : state.phase === 'lost' ? 'BREACHED' : 'STANDBY';
  phaseLabel.className = `phase-label ${paused ? 'paused' : state.phase}`;
  pauseOverlay.classList.toggle('hidden', !paused);
  pauseButton.textContent = paused ? '▶' : 'Ⅱ';
  pauseButton.setAttribute('aria-label', paused ? 'Resume simulation' : 'Pause simulation');
  pauseButton.disabled = state.phase === 'won' || state.phase === 'lost';
  const running = state.phase === 'running';
  startWaveButton.disabled = running || state.phase === 'won' || state.phase === 'lost';
  startWaveLabel.textContent = running ? 'WAVE IN PROGRESS' : state.phase === 'won' ? 'SECTOR SECURE' : state.phase === 'lost' ? 'CORE LOST' : state.wave === 0 ? 'INITIALIZE WAVE' : 'DEPLOY NEXT WAVE';
  for (const button of turretButtons) {
    const kind = button.dataset.turret as TurretKind;
    button.classList.toggle('unaffordable', state.credits < TURRETS[kind].cost);
  }
  updateWavePanel();
  if (force || state.credits !== lastRenderedCredits) {
    renderSelectedPanel();
    lastRenderedCredits = state.credits;
  }
}

function launchWave(): void {
  const definition = startWave(state);
  if (!definition) return;
  paused = false;
  modal.classList.add('hidden');
  announce(`WAVE ${pad(definition.wave)} // INCURSION`, definition.name.toUpperCase(), `${definition.count} hostiles detected on the slime route.`);
  updateHud(true);
}

function togglePause(): void {
  if (state.phase === 'won' || state.phase === 'lost') return;
  paused = !paused;
  updateHud(true);
  showToast(paused ? 'Simulation paused' : 'Simulation resumed');
}

function showEndModal(won: boolean): void {
  const map = getMapById(state.mapId);
  modalKicker.textContent = won ? 'SIMULATION COMPLETE' : 'CONNECTION TERMINATED';
  modalTitle.textContent = won ? 'SECTOR SECURE' : 'CORE BREACHED';
  modalCopy.textContent = won
    ? `All eight incursions repelled on ${map.name}. The defense grid held.`
    : `The slime route reached critical mass on ${map.name}. Rebuild and try a new defense layout.`;
  modalScoreValue.textContent = state.score.toLocaleString('en-US');
  modal.classList.remove('hidden');
}

function handleGameEvents(events: GameEvent[]): void {
  battlefield.handleEvents(events);
  for (const event of events) {
    if (event.type === 'leak') showToast(`Core breach · −${event.damage} integrity`);
    if (event.type === 'waveComplete') {
      if (event.final) {
        announce('ALL WAVES REPELLED', 'SECTOR SECURE', `Final score ${state.score.toLocaleString('en-US')} · Defense grid holding.`);
      } else {
        announce(`WAVE ${pad(event.wave)} CLEARED`, `+${event.bonus} CR RECOVERED`, 'Reinforce the grid before the next incursion.');
      }
    }
    if (event.type === 'gameOver') showEndModal(event.won);
  }
  if (events.some((event) => event.type !== 'shot' && event.type !== 'spawn')) {
    updateHud(events.some((event) => event.type === 'waveComplete' || event.type === 'gameOver'));
  }
}

function restart(): void {
  state = createInitialState(state.mapId);
  paused = false;
  modal.classList.add('hidden');
  battlefield.reset();
  battlefield.setMap(state.mapId);
  selectTurret('pulse');
  updateHud(true);
  announce('DEFENSE NETWORK', 'SIMULATION RESET', 'Build your defense grid before the first incursion.');
}

for (const button of turretButtons) {
  button.addEventListener('click', () => selectTurret(button.dataset.turret as TurretKind));
}
startWaveButton.addEventListener('click', launchWave);
pauseButton.addEventListener('click', togglePause);
element<HTMLButtonElement>('restart-button').addEventListener('click', restart);
element<HTMLButtonElement>('modal-restart').addEventListener('click', restart);

window.addEventListener('keydown', (event) => {
  if (event.key === '1') selectTurret('pulse');
  if (event.key === '2') selectTurret('mortar');
  if (event.key === '3') selectTurret('cryo');
  if (event.key.toLowerCase() === 'p') togglePause();
  if (event.key.toLowerCase() === 'r') restart();
  if (event.code === 'Space') {
    event.preventDefault();
    if (state.phase === 'prep') launchWave();
    else togglePause();
  }
});

function frame(now: number): void {
  const delta = Math.min(0.05, Math.max(0, (now - previousTime) / 1000));
  previousTime = now;
  if (!paused && state.phase === 'running') {
    const events = updateGame(state, delta);
    if (events.length > 0) handleGameEvents(events);
  }
  battlefield.render(state, selectedKind, delta);
  if (now - lastHudUpdate > 100) {
    updateHud();
    lastHudUpdate = now;
  }
  requestAnimationFrame(frame);
}

battlefield.setMap(state.mapId);
renderMapList();
renderMapInfo();
selectTurret('pulse');
updateHud(true);
announce('DEFENSE NETWORK', 'AWAITING DEPLOYMENT', 'Build your defense grid before the first incursion.');
requestAnimationFrame(frame);

