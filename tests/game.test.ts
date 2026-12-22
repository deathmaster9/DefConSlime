import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  MAPS,
  TOTAL_WAVES,
  TURRETS,
  buildTurret,
  cellToWorld,
  createInitialState,
  getMapById,
  getMapRuntime,
  getPathPosition,
  getWaveDefinition,
  startWave,
  updateGame,
} from '../src/game';
import type { Enemy, EnemyKind, GameState } from '../src/game';

function makeEnemy(id: number, kind: EnemyKind = 'slime', distance = 0): Enemy {
  const hp = kind === 'tank' ? 138 : kind === 'boss' ? 420 : kind === 'runner' ? 32 : 44;
  return {
    id,
    kind,
    hp,
    maxHp: hp,
    speed: 0,
    distance,
    reward: 14,
    damage: 1,
    slowUntil: 0,
    slowFactor: 1,
  };
}

function makeRunningState(mapId?: string): GameState {
  const state = createInitialState(mapId);
  state.phase = 'running';
  state.wave = 1;
  state.spawnRemaining = 0;
  return state;
}

describe('map definitions', () => {
  it('has multiple maps with valid configurations', () => {
    expect(MAPS.length).toBeGreaterThanOrEqual(4);
    for (const map of MAPS) {
      expect(map.id).toBeTruthy();
      expect(map.name).toBeTruthy();
      expect(map.pathCells.length).toBeGreaterThan(1);
      expect(map.gridCols).toBeGreaterThan(0);
      expect(map.gridRows).toBeGreaterThan(0);
      expect(map.startingCredits).toBeGreaterThan(0);
      expect(map.startingLives).toBeGreaterThan(0);
      for (const cell of map.pathCells) {
        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThan(map.gridCols);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeLessThan(map.gridRows);
      }
      for (const cell of map.blockedCells) {
        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThan(map.gridCols);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeLessThan(map.gridRows);
      }
    }
  });

  it('gets map by id and throws for unknown maps', () => {
    const map = getMapById(MAPS[0].id);
    expect(map.id).toBe(MAPS[0].id);
    expect(() => getMapById('nonexistent')).toThrow('Unknown map');
  });

  it('computes runtime path data for each map', () => {
    for (const map of MAPS) {
      const runtime = getMapRuntime(map.id);
      expect(runtime.definition.id).toBe(map.id);
      expect(runtime.pathPoints.length).toBe(map.pathCells.length);
      expect(runtime.pathLength).toBeGreaterThan(0);
      expect(runtime.segmentLengths.length).toBe(map.pathCells.length - 1);
    }
  });

  it('caches map runtime data', () => {
    const runtime1 = getMapRuntime(MAPS[0].id);
    const runtime2 = getMapRuntime(MAPS[0].id);
    expect(runtime1).toBe(runtime2);
  });
});

describe('defense grid', () => {
  it('starts with a fresh economy and a continuous path', () => {
    const state = createInitialState();
    const map = getMapById(state.mapId);
    const runtime = getMapRuntime(state.mapId);
    expect(state.credits).toBe(map.startingCredits);
    expect(state.lives).toBe(map.startingLives);
    expect(state.phase).toBe('prep');
    expect(getPathPosition(0, runtime).position).toEqual(cellToWorld(map.pathCells[0], map));
    expect(getPathPosition(runtime.pathLength, runtime).position).toEqual(
      getPathPosition(runtime.pathLength + 100, runtime).position,
    );
    expect(runtime.pathLength).toBeGreaterThan(CELL_SIZE * 5);
  });

  it('supports creating initial state for each map', () => {
    for (const map of MAPS) {
      const state = createInitialState(map.id);
      expect(state.mapId).toBe(map.id);
      expect(state.credits).toBe(map.startingCredits);
      expect(state.lives).toBe(map.startingLives);
    }
  });

  it('rejects route cells, occupied cells, and unaffordable turrets', () => {
    const state = createInitialState();
    const map = getMapById(state.mapId);
    expect(buildTurret(state, 'pulse', map.pathCells[0])).toEqual({ ok: false, error: 'Cannot build on the slime route' });
    const cell = { x: 1, y: 3 };
    const built = buildTurret(state, 'pulse', cell);
    expect(built.ok).toBe(true);
    expect(state.credits).toBe(map.startingCredits - TURRETS.pulse.cost);
    expect(buildTurret(state, 'pulse', cell).ok).toBe(false);
    state.credits = 0;
    expect(buildTurret(state, 'mortar', { x: 2, y: 3 })).toEqual({ ok: false, error: 'Insufficient credits' });
  });

  it('rejects building on blocked cells', () => {
    for (const map of MAPS) {
      if (map.blockedCells.length === 0) continue;
      const state = createInitialState(map.id);
      const result = buildTurret(state, 'pulse', map.blockedCells[0]);
      expect(result).toEqual({ ok: false, error: 'Terrain blocks construction' });
    }
  });
});

describe('wave simulation', () => {
  it('spawns enemies over time and advances them along the route', () => {
    const state = createInitialState();
    const definition = startWave(state);
    expect(definition?.wave).toBe(1);
    expect(state.phase).toBe('running');
    const firstEvents = updateGame(state, 0.01);
    expect(firstEvents.filter((event) => event.type === 'spawn')).toHaveLength(1);
    expect(state.enemies).toHaveLength(1);
    const initialDistance = state.enemies[0].distance;
    updateGame(state, 0.5);
    expect(state.enemies[0].distance).toBeGreaterThan(initialDistance);
    expect(startWave(state)).toBeNull();
  });

  it('fires at enemies in range, awards credits, and completes a cleared wave', () => {
    const state = makeRunningState();
    const built = buildTurret(state, 'pulse', { x: 1, y: 3 });
    expect(built.ok).toBe(true);
    state.enemies = [makeEnemy(90)];
    state.enemies[0].hp = 10;
    const creditsBeforeKill = state.credits;
    const events = updateGame(state, 0.01);
    expect(events.some((event) => event.type === 'shot')).toBe(true);
    expect(events.some((event) => event.type === 'kill')).toBe(true);
    expect(state.enemies).toHaveLength(0);
    expect(state.credits).toBe(creditsBeforeKill + 14 + getWaveDefinition(1).bonus);
    expect(state.phase).toBe('prep');
  });

  it('applies cryo slows and mortar splash damage to groups', () => {
    const cryoState = makeRunningState();
    buildTurret(cryoState, 'cryo', { x: 1, y: 3 });
    cryoState.enemies = [makeEnemy(1), makeEnemy(2, 'slime', 0.2)];
    updateGame(cryoState, 0.01);
    expect(cryoState.enemies[0].slowUntil).toBeGreaterThan(cryoState.time);
    expect(cryoState.enemies[0].slowFactor).toBe(TURRETS.cryo.slow);

    const mortarState = makeRunningState();
    buildTurret(mortarState, 'mortar', { x: 1, y: 3 });
    mortarState.enemies = [makeEnemy(1, 'tank'), makeEnemy(2, 'tank', 0.2)];
    const initialHp = mortarState.enemies[1].hp;
    updateGame(mortarState, 0.01);
    expect(mortarState.enemies[1].hp).toBeLessThan(initialHp);
  });

  it('damages the core on leaks and ends the run at zero integrity', () => {
    const state = makeRunningState();
    const runtime = getMapRuntime(state.mapId);
    state.lives = 1;
    state.enemies = [makeEnemy(1)];
    state.enemies[0].distance = runtime.pathLength - 0.01;
    state.enemies[0].speed = 10;
    const events = updateGame(state, 0.1);
    expect(state.lives).toBe(0);
    expect(state.phase).toBe('lost');
    expect(events.some((event) => event.type === 'leak')).toBe(true);
    expect(events.some((event) => event.type === 'gameOver' && !event.won)).toBe(true);
  });

  it('marks the final cleared wave as a win', () => {
    const state = makeRunningState();
    state.wave = TOTAL_WAVES;
    const events = updateGame(state, 0.01);
    expect(state.phase).toBe('won');
    expect(events.some((event) => event.type === 'waveComplete' && event.final)).toBe(true);
    expect(events.some((event) => event.type === 'gameOver' && event.won)).toBe(true);
  });

  it('simulates a wave on each map without errors', () => {
    for (const map of MAPS) {
      const state = createInitialState(map.id);
      startWave(state);
      for (let i = 0; i < 100; i += 1) {
        updateGame(state, 0.1);
      }
      expect(state.time).toBeGreaterThan(0);
    }
  });
});

