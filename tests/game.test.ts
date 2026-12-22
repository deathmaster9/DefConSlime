import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  PATH_CELLS,
  PATH_LENGTH,
  STARTING_CREDITS,
  TOTAL_WAVES,
  TURRETS,
  buildTurret,
  cellToWorld,
  createInitialState,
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

function makeRunningState(): GameState {
  const state = createInitialState();
  state.phase = 'running';
  state.wave = 1;
  state.spawnRemaining = 0;
  return state;
}

describe('defense grid', () => {
  it('starts with a fresh economy and a continuous path', () => {
    const state = createInitialState();
    expect(state.credits).toBe(STARTING_CREDITS);
    expect(state.lives).toBe(20);
    expect(state.phase).toBe('prep');
    expect(getPathPosition(0).position).toEqual(cellToWorld(PATH_CELLS[0]));
    expect(getPathPosition(PATH_LENGTH).position).toEqual(getPathPosition(PATH_LENGTH + 100).position);
    expect(PATH_LENGTH).toBeGreaterThan(CELL_SIZE * 10);
  });

  it('rejects route cells, occupied cells, and unaffordable turrets', () => {
    const state = createInitialState();
    expect(buildTurret(state, 'pulse', PATH_CELLS[0])).toEqual({ ok: false, error: 'Cannot build on the slime route' });
    const cell = { x: 1, y: 3 };
    const built = buildTurret(state, 'pulse', cell);
    expect(built.ok).toBe(true);
    expect(state.credits).toBe(STARTING_CREDITS - TURRETS.pulse.cost);
    expect(buildTurret(state, 'pulse', cell).ok).toBe(false);
    state.credits = 0;
    expect(buildTurret(state, 'mortar', { x: 2, y: 3 })).toEqual({ ok: false, error: 'Insufficient credits' });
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
    state.lives = 1;
    state.enemies = [makeEnemy(1)];
    state.enemies[0].distance = PATH_LENGTH - 0.01;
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
});
