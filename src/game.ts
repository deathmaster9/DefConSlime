export const GRID_COLS = 12;
export const GRID_ROWS = 9;
export const CELL_SIZE = 1.15;
export const TOTAL_WAVES = 8;
export const STARTING_CREDITS = 260;
export const STARTING_LIVES = 20;

export interface Cell {
  x: number;
  y: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export type TurretKind = 'pulse' | 'mortar' | 'cryo';
export type EnemyKind = 'slime' | 'runner' | 'tank' | 'boss';
export type GamePhase = 'prep' | 'running' | 'won' | 'lost';

export interface TurretDefinition {
  name: string;
  role: string;
  cost: number;
  range: number;
  damage: number;
  cooldown: number;
  color: string;
  description: string;
  splash?: number;
  slow?: number;
  slowDuration?: number;
}

export interface Turret {
  id: number;
  kind: TurretKind;
  cell: Cell;
  cooldown: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  speed: number;
  distance: number;
  reward: number;
  damage: number;
  slowUntil: number;
  slowFactor: number;
}

export interface GameState {
  credits: number;
  lives: number;
  score: number;
  wave: number;
  phase: GamePhase;
  time: number;
  turrets: Turret[];
  enemies: Enemy[];
  nextId: number;
  spawnRemaining: number;
  spawnTimer: number;
  spawnInterval: number;
}

export interface WaveDefinition {
  wave: number;
  name: string;
  count: number;
  interval: number;
  hpMultiplier: number;
  speedMultiplier: number;
  bonus: number;
  kinds: EnemyKind[];
}

export type GameEvent =
  | { type: 'spawn'; enemyId: number; kind: EnemyKind; position: Vec2 }
  | { type: 'shot'; turretId: number; kind: TurretKind; targetId: number; from: Vec2; to: Vec2 }
  | { type: 'kill'; enemyId: number; kind: EnemyKind; position: Vec2; reward: number }
  | { type: 'leak'; enemyId: number; kind: EnemyKind; position: Vec2; damage: number }
  | { type: 'waveComplete'; wave: number; bonus: number; final: boolean }
  | { type: 'gameOver'; won: boolean };

export type BuildResult = { ok: true; turret: Turret } | { ok: false; error: string };

export const TURRETS: Record<TurretKind, TurretDefinition> = {
  pulse: {
    name: 'Pulse turret',
    role: 'RAPID / SINGLE TARGET',
    cost: 60,
    range: 3.25,
    damage: 20,
    cooldown: 0.48,
    color: '#55e6d4',
    description: 'Fast, reliable energy bolts. Excellent all-round coverage.',
  },
  mortar: {
    name: 'Mortar turret',
    role: 'HEAVY / AREA DAMAGE',
    cost: 110,
    range: 4.4,
    damage: 58,
    cooldown: 1.35,
    color: '#ffbf69',
    description: 'Slow shells with splash damage for dense slime packs.',
    splash: 1.35,
  },
  cryo: {
    name: 'Cryo turret',
    role: 'CONTROL / SLOW FIELD',
    cost: 85,
    range: 2.85,
    damage: 10,
    cooldown: 0.72,
    color: '#b39dff',
    description: 'Chills a small group, buying your other turrets time.',
    splash: 1.05,
    slow: 0.45,
    slowDuration: 1.8,
  },
};

export const PATH_CELLS: readonly Cell[] = [
  { x: 0, y: 4 },
  { x: 1, y: 4 },
  { x: 2, y: 4 },
  { x: 3, y: 4 },
  { x: 3, y: 3 },
  { x: 3, y: 2 },
  { x: 3, y: 1 },
  { x: 4, y: 1 },
  { x: 5, y: 1 },
  { x: 6, y: 1 },
  { x: 6, y: 2 },
  { x: 6, y: 3 },
  { x: 6, y: 4 },
  { x: 6, y: 5 },
  { x: 7, y: 5 },
  { x: 8, y: 5 },
  { x: 9, y: 5 },
  { x: 9, y: 4 },
  { x: 9, y: 3 },
  { x: 9, y: 2 },
  { x: 10, y: 2 },
  { x: 11, y: 2 },
];

export const BLOCKED_CELLS: readonly Cell[] = [
  { x: 1, y: 1 },
  { x: 1, y: 7 },
  { x: 7, y: 7 },
  { x: 10, y: 7 },
  { x: 4, y: 4 },
];

export function cellKey(cell: Cell): string {
  return `${cell.x}:${cell.y}`;
}

export function cellToWorld(cell: Cell): Vec2 {
  return {
    x: (cell.x - (GRID_COLS - 1) / 2) * CELL_SIZE,
    z: (cell.y - (GRID_ROWS - 1) / 2) * CELL_SIZE,
  };
}

export function worldToCell(point: Vec2): Cell {
  return {
    x: Math.round(point.x / CELL_SIZE + (GRID_COLS - 1) / 2),
    y: Math.round(point.z / CELL_SIZE + (GRID_ROWS - 1) / 2),
  };
}

export function isInsideGrid(cell: Cell): boolean {
  return cell.x >= 0 && cell.x < GRID_COLS && cell.y >= 0 && cell.y < GRID_ROWS;
}

export function isPathCell(cell: Cell): boolean {
  return PATH_CELLS.some((pathCell) => pathCell.x === cell.x && pathCell.y === cell.y);
}

export function isBlockedCell(cell: Cell): boolean {
  return BLOCKED_CELLS.some((blockedCell) => blockedCell.x === cell.x && blockedCell.y === cell.y);
}

export const PATH_POINTS: readonly Vec2[] = PATH_CELLS.map(cellToWorld);
const SEGMENT_LENGTHS = PATH_POINTS.slice(1).map((point, index) => {
  const previous = PATH_POINTS[index];
  return Math.hypot(point.x - previous.x, point.z - previous.z);
});

export const PATH_LENGTH = SEGMENT_LENGTHS.reduce((total, length) => total + length, 0);

export interface PathPosition {
  position: Vec2;
  angle: number;
}

export function getPathPosition(distance: number): PathPosition {
  let remaining = Math.max(0, Math.min(distance, PATH_LENGTH));
  for (let index = 0; index < SEGMENT_LENGTHS.length; index += 1) {
    const start = PATH_POINTS[index];
    const end = PATH_POINTS[index + 1];
    const length = SEGMENT_LENGTHS[index];
    const angle = Math.atan2(end.x - start.x, end.z - start.z);
    if (remaining <= length || index === SEGMENT_LENGTHS.length - 1) {
      const progress = length === 0 ? 0 : Math.min(1, remaining / length);
      return {
        position: {
          x: start.x + (end.x - start.x) * progress,
          z: start.z + (end.z - start.z) * progress,
        },
        angle,
      };
    }
    remaining -= length;
  }
  const last = PATH_POINTS[PATH_POINTS.length - 1];
  return { position: last, angle: 0 };
}

const WAVE_NAMES = [
  'First contact',
  'Quicklings',
  'Green tide',
  'Heavy bloom',
  'Split decision',
  'No safe ground',
  'Final swelling',
  'The motherlode',
];

const ENEMY_STATS: Record<EnemyKind, { hp: number; speed: number; reward: number; damage: number }> = {
  slime: { hp: 44, speed: 0.88, reward: 14, damage: 1 },
  runner: { hp: 32, speed: 1.38, reward: 17, damage: 1 },
  tank: { hp: 138, speed: 0.58, reward: 32, damage: 2 },
  boss: { hp: 420, speed: 0.44, reward: 140, damage: 5 },
};

export function getWaveDefinition(wave: number): WaveDefinition {
  const safeWave = Math.max(1, Math.min(TOTAL_WAVES, Math.floor(wave)));
  const count = 6 + safeWave * 2;
  const kinds = Array.from({ length: count }, (_, index): EnemyKind => {
    if (safeWave === TOTAL_WAVES && index === count - 1) return 'boss';
    if (safeWave >= 4 && index % 6 === 5) return 'tank';
    if (safeWave >= 2 && index % 4 === 3) return 'runner';
    return 'slime';
  });
  return {
    wave: safeWave,
    name: WAVE_NAMES[safeWave - 1],
    count,
    interval: Math.max(0.34, 0.88 - safeWave * 0.055),
    hpMultiplier: 1 + (safeWave - 1) * 0.24,
    speedMultiplier: 1 + (safeWave - 1) * 0.035,
    bonus: 35 + safeWave * 12,
    kinds,
  };
}

export function createInitialState(): GameState {
  return {
    credits: STARTING_CREDITS,
    lives: STARTING_LIVES,
    score: 0,
    wave: 0,
    phase: 'prep',
    time: 0,
    turrets: [],
    enemies: [],
    nextId: 1,
    spawnRemaining: 0,
    spawnTimer: 0,
    spawnInterval: 1,
  };
}

export function getBuildError(state: GameState, kind: TurretKind, cell: Cell): string | null {
  if (state.phase === 'won' || state.phase === 'lost') return 'Simulation terminated';
  if (!isInsideGrid(cell)) return 'Outside the defense grid';
  if (isPathCell(cell)) return 'Cannot build on the slime route';
  if (isBlockedCell(cell)) return 'Terrain blocks construction';
  if (state.turrets.some((turret) => turret.cell.x === cell.x && turret.cell.y === cell.y)) {
    return 'Grid cell already occupied';
  }
  if (state.credits < TURRETS[kind].cost) return 'Insufficient credits';
  return null;
}

export function buildTurret(state: GameState, kind: TurretKind, cell: Cell): BuildResult {
  const error = getBuildError(state, kind, cell);
  if (error) return { ok: false, error };
  const turret: Turret = {
    id: state.nextId,
    kind,
    cell: { ...cell },
    cooldown: 0,
  };
  state.nextId += 1;
  state.credits -= TURRETS[kind].cost;
  state.turrets.push(turret);
  return { ok: true, turret };
}

export function startWave(state: GameState): WaveDefinition | null {
  if (state.phase !== 'prep' || state.wave >= TOTAL_WAVES) return null;
  const definition = getWaveDefinition(state.wave + 1);
  state.wave = definition.wave;
  state.phase = 'running';
  state.spawnRemaining = definition.count;
  state.spawnTimer = 0;
  state.spawnInterval = definition.interval;
  for (const turret of state.turrets) turret.cooldown = 0;
  return definition;
}

function spawnEnemy(state: GameState, kind: EnemyKind, definition: WaveDefinition): Enemy {
  const stats = ENEMY_STATS[kind];
  const maxHp = Math.round(stats.hp * definition.hpMultiplier);
  const enemy: Enemy = {
    id: state.nextId,
    kind,
    hp: maxHp,
    maxHp,
    speed: stats.speed * definition.speedMultiplier,
    distance: 0,
    reward: stats.reward + definition.wave * 2,
    damage: stats.damage,
    slowUntil: 0,
    slowFactor: 1,
  };
  state.nextId += 1;
  state.enemies.push(enemy);
  return enemy;
}

function distanceBetween(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function updateGame(state: GameState, delta: number): GameEvent[] {
  const step = Math.max(0, delta);
  const events: GameEvent[] = [];
  state.time += step;
  if (state.phase !== 'running' || step === 0) return events;

  const definition = getWaveDefinition(state.wave);
  state.spawnTimer -= step;
  while (state.spawnRemaining > 0 && state.spawnTimer <= 0) {
    const kind = definition.kinds[definition.count - state.spawnRemaining];
    const enemy = spawnEnemy(state, kind, definition);
    events.push({
      type: 'spawn',
      enemyId: enemy.id,
      kind: enemy.kind,
      position: getPathPosition(enemy.distance).position,
    });
    state.spawnRemaining -= 1;
    state.spawnTimer += state.spawnInterval;
  }

  for (const enemy of state.enemies) {
    if (state.phase === 'lost') break;
    const slow = state.time < enemy.slowUntil ? enemy.slowFactor : 1;
    enemy.distance += enemy.speed * slow * step;
    if (enemy.distance >= PATH_LENGTH) {
      state.lives = Math.max(0, state.lives - enemy.damage);
      events.push({
        type: 'leak',
        enemyId: enemy.id,
        kind: enemy.kind,
        position: getPathPosition(PATH_LENGTH).position,
        damage: enemy.damage,
      });
      if (state.lives === 0) {
        state.phase = 'lost';
        events.push({ type: 'gameOver', won: false });
      }
    }
  }
  state.enemies = state.enemies.filter((enemy) => enemy.distance < PATH_LENGTH && enemy.hp > 0);
  if (state.phase === 'lost') return events;

  const killed = new Set<number>();
  for (const turret of state.turrets) {
    turret.cooldown -= step;
    if (turret.cooldown > 0) continue;
    const turretDefinition = TURRETS[turret.kind];
    const origin = cellToWorld(turret.cell);
    const target = state.enemies
      .filter((enemy) => enemy.hp > 0 && distanceBetween(origin, getPathPosition(enemy.distance).position) <= turretDefinition.range)
      .sort((a, b) => b.distance - a.distance)[0];
    if (!target) {
      turret.cooldown = 0;
      continue;
    }

    turret.cooldown = turretDefinition.cooldown;
    const targetPosition = getPathPosition(target.distance).position;
    events.push({
      type: 'shot',
      turretId: turret.id,
      kind: turret.kind,
      targetId: target.id,
      from: origin,
      to: targetPosition,
    });

    const splash = turretDefinition.splash;
    const hits = splash
      ? state.enemies.filter((enemy) => enemy.hp > 0 && distanceBetween(targetPosition, getPathPosition(enemy.distance).position) <= splash)
      : [target];
    for (const enemy of hits) {
      if (killed.has(enemy.id)) continue;
      const damage = enemy.id === target.id ? turretDefinition.damage : turretDefinition.damage * 0.65;
      enemy.hp -= damage;
      if (turretDefinition.slow && turretDefinition.slowDuration) {
        enemy.slowFactor = state.time < enemy.slowUntil
          ? Math.min(enemy.slowFactor, turretDefinition.slow)
          : turretDefinition.slow;
        enemy.slowUntil = Math.max(enemy.slowUntil, state.time + turretDefinition.slowDuration);
      }
      if (enemy.hp <= 0) {
        killed.add(enemy.id);
        state.credits += enemy.reward;
        state.score += enemy.reward * 10;
        events.push({
          type: 'kill',
          enemyId: enemy.id,
          kind: enemy.kind,
          position: getPathPosition(enemy.distance).position,
          reward: enemy.reward,
        });
      }
    }
  }
  state.enemies = state.enemies.filter((enemy) => enemy.hp > 0 && !killed.has(enemy.id));

  if (state.spawnRemaining === 0 && state.enemies.length === 0) {
    const final = state.wave >= TOTAL_WAVES;
    state.credits += definition.bonus;
    state.score += state.wave * 250;
    state.phase = final ? 'won' : 'prep';
    events.push({ type: 'waveComplete', wave: state.wave, bonus: definition.bonus, final });
    if (final) events.push({ type: 'gameOver', won: true });
  }
  return events;
}
