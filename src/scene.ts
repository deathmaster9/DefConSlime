import * as THREE from 'three';
import {
  CELL_SIZE,
  TURRETS,
  cellToWorld,
  getBuildError,
  getMapRuntime,
  getPathPosition,
  isInsideGrid,
  isPathCell,
  worldToCell,
} from './game';

import type { Cell, Enemy, EnemyKind, GameEvent, GameState, MapDefinition, MapRuntime, Turret, TurretKind, Vec2 } from './game';

interface BattlefieldOptions {
  onCellClick: (cell: Cell) => void;
  onHover: (cell: Cell | null) => void;
}

interface TurretVisual {
  group: THREE.Group;
  head: THREE.Group;
  ring: THREE.Mesh;
  kind: TurretKind;
}

interface EnemyVisual {
  group: THREE.Group;
  body: THREE.Mesh;
  healthFill: THREE.Sprite;
  healthBackground: THREE.Sprite;
  kind: EnemyKind;
}

interface Effect {
  object: THREE.Object3D;
  materials: THREE.Material[];
  life: number;
  maxLife: number;
  from?: THREE.Vector3;
  to?: THREE.Vector3;
  velocity?: THREE.Vector3;
  growth?: number;
}

const ENEMY_COLORS: Record<EnemyKind, string> = {
  slime: '#8fdd62',
  runner: '#d8ef69',
  tank: '#b58cff',
  boss: '#ff6b7f',
};

const ENEMY_SCALES: Record<EnemyKind, number> = {
  slime: 1,
  runner: 0.78,
  tank: 1.22,
  boss: 1.55,
};

function material(color: string, emissive = color, intensity = 0.12): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness: 0.58,
    metalness: 0.45,
  });
}

export class Battlefield {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly turretVisuals = new Map<number, TurretVisual>();
  private readonly enemyVisuals = new Map<number, EnemyVisual>();
  private readonly effects: Effect[] = [];
  private readonly hoverGroup = new THREE.Group();
  private readonly hoverTile: THREE.Mesh;
  private readonly hoverRing: THREE.Mesh;
  private readonly boardGroup = new THREE.Group();
  private coreCrystal: THREE.Mesh | null = null;
  private coreRing: THREE.Mesh | null = null;
  private coreLight: THREE.PointLight | null = null;
  private portalRing: THREE.Mesh | null = null;
  private readonly resizeObserver: ResizeObserver | null;
  private state: GameState | null = null;
  private runtime: MapRuntime | null = null;
  private selectedKind: TurretKind = 'pulse';
  private hoverCell: Cell | null = null;
  private elapsed = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: BattlefieldOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('aria-label', 'Interactive Three.js tower defense battlefield');
    this.renderer.domElement.style.touchAction = 'none';
    container.append(this.renderer.domElement);

    this.scene.background = new THREE.Color('#07110f');
    this.scene.fog = new THREE.Fog('#07110f', 24, 44);
    this.camera = new THREE.OrthographicCamera(-8, 8, 6, -6, 0.1, 100);
    this.camera.position.set(11, 15, 16);
    this.camera.lookAt(0, 0, 0);

    this.addLighting();
    this.addAtmosphere();
    this.scene.add(this.boardGroup);

    this.hoverTile = new THREE.Mesh(
      new THREE.BoxGeometry(CELL_SIZE * 0.88, 0.035, CELL_SIZE * 0.88),
      new THREE.MeshBasicMaterial({ color: '#55e6d4', transparent: true, opacity: 0.24, depthWrite: false }),
    );
    this.hoverTile.position.y = 0.12;
    this.hoverGroup.add(this.hoverTile);
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1, 64),
      new THREE.MeshBasicMaterial({ color: '#55e6d4', transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.position.y = 0.1;
    this.hoverGroup.add(this.hoverRing);
    this.hoverGroup.visible = false;
    this.scene.add(this.hoverGroup);

    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('click', this.handleClick);
    window.addEventListener('resize', this.handleResize);
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(this.handleResize);
    this.resizeObserver?.observe(container);
    this.resize();
  }

  private readonly handleResize = () => {
    this.resize();
  };

  private readonly handlePointerMove = (event: PointerEvent) => {
    this.hoverCell = this.pickCell(event);
    this.options.onHover(this.hoverCell);
    this.updateHover();
  };

  private readonly handlePointerLeave = () => {
    this.hoverCell = null;
    this.options.onHover(null);
    this.updateHover();
  };

  private readonly handleClick = (event: MouseEvent) => {
    const cell = this.pickCell(event);
    if (cell) this.options.onCellClick(cell);
  };

  private addLighting(): void {
    const hemisphere = new THREE.HemisphereLight('#c5fff1', '#07110f', 1.65);
    this.scene.add(hemisphere);
    const keyLight = new THREE.DirectionalLight('#d8fff4', 2.4);
    keyLight.position.set(-6, 12, 8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 30;
    this.scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#5b8cff', 1.1);
    rimLight.position.set(8, 5, -8);
    this.scene.add(rimLight);
  }

  private clearBoard(): void {
    for (const child of [...this.boardGroup.children]) {
      this.boardGroup.remove(child);
      this.disposeObject(child);
    }
    this.coreCrystal = null;
    this.coreRing = null;
    this.coreLight = null;
    this.portalRing = null;
  }

  private buildBoard(runtime: MapRuntime): void {
    this.clearBoard();
    const map = runtime.definition;
    const { gridCols, gridRows, blockedCells } = map;
    const boardWidth = gridCols * CELL_SIZE;
    const boardDepth = gridRows * CELL_SIZE;

    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(boardWidth + 0.55, 0.28, boardDepth + 0.55),
      material('#0b201c', '#123d33', 0.2),
    );
    foundation.position.y = -0.22;
    foundation.receiveShadow = true;
    this.boardGroup.add(foundation);

    const cellGeometry = new THREE.BoxGeometry(CELL_SIZE * 0.96, 0.1, CELL_SIZE * 0.96);
    const normalMaterial = material('#102a24', '#123d33', 0.12);
    const alternateMaterial = material('#123129', '#174a3d', 0.14);
    const pathMaterial = material('#124a40', '#1d8b73', 0.42);
    const blockedMaterial = material('#1b302b', '#203d35', 0.1);
    for (let y = 0; y < gridRows; y += 1) {
      for (let x = 0; x < gridCols; x += 1) {
        const cell = { x, y };
        const position = cellToWorld(cell, map);
        const cellMaterial = isPathCell(cell, map)
          ? pathMaterial
          : blockedCells.some((blocked) => blocked.x === x && blocked.y === y)
            ? blockedMaterial
            : (x + y) % 2 === 0
              ? normalMaterial
              : alternateMaterial;
        const tile = new THREE.Mesh(cellGeometry, cellMaterial);
        tile.position.set(position.x, -0.015, position.z);
        tile.receiveShadow = true;
        this.boardGroup.add(tile);
      }
    }

    const gridPositions: number[] = [];
    const left = -boardWidth / 2;
    const right = boardWidth / 2;
    const top = -boardDepth / 2;
    const bottom = boardDepth / 2;
    for (let x = 0; x <= gridCols; x += 1) {
      const worldX = left + x * CELL_SIZE;
      gridPositions.push(worldX, 0.055, top, worldX, 0.055, bottom);
    }
    for (let y = 0; y <= gridRows; y += 1) {
      const worldZ = top + y * CELL_SIZE;
      gridPositions.push(left, 0.055, worldZ, right, 0.055, worldZ);
    }
    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
    const grid = new THREE.LineSegments(
      gridGeometry,
      new THREE.LineBasicMaterial({ color: '#2b5a4c', transparent: true, opacity: 0.48 }),
    );
    this.boardGroup.add(grid);

    const routeGeometry = new THREE.BufferGeometry().setFromPoints(
      runtime.pathPoints.map((point) => new THREE.Vector3(point.x, 0.09, point.z)),
    );
    const route = new THREE.Line(
      routeGeometry,
      new THREE.LineBasicMaterial({ color: '#55e6d4', transparent: true, opacity: 0.48 }),
    );
    this.boardGroup.add(route);

    for (let index = 0; index < runtime.pathPoints.length - 1; index += 1) {
      const start = runtime.pathPoints[index];
      const end = runtime.pathPoints[index + 1];
      const midpoint = new THREE.Vector3((start.x + end.x) / 2, 0.115, (start.z + end.z) / 2);
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.28, 3),
        new THREE.MeshBasicMaterial({ color: '#77f2d5', transparent: true, opacity: 0.65 }),
      );
      arrow.position.copy(midpoint);
      arrow.rotation.x = Math.PI / 2;
      arrow.rotation.z = -Math.atan2(end.x - start.x, end.z - start.z);
      this.boardGroup.add(arrow);
    }

    for (const cell of blockedCells) {
      const position = cellToWorld(cell, map);
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.34, 0),
        material('#29433a', '#1b352d', 0.12),
      );
      rock.position.set(position.x, 0.25, position.z);
      rock.rotation.set(0.2, cell.x * 0.7, 0.1);
      rock.castShadow = true;
      this.boardGroup.add(rock);
      const smallRock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.17, 0),
        material('#35544a', '#1b352d', 0.1),
      );
      smallRock.position.set(position.x + 0.28, 0.14, position.z - 0.2);
      smallRock.castShadow = true;
      this.boardGroup.add(smallRock);
    }

    const borderMaterial = new THREE.MeshBasicMaterial({ color: '#3b7b68', transparent: true, opacity: 0.65 });
    const borderGeometryX = new THREE.BoxGeometry(boardWidth + 0.7, 0.045, 0.045);
    const borderGeometryZ = new THREE.BoxGeometry(0.045, 0.045, boardDepth + 0.7);
    for (const z of [top - 0.28, bottom + 0.28]) {
      const border = new THREE.Mesh(borderGeometryX, borderMaterial);
      border.position.set(0, 0.02, z);
      this.boardGroup.add(border);
    }
    for (const x of [left - 0.28, right + 0.28]) {
      const border = new THREE.Mesh(borderGeometryZ, borderMaterial);
      border.position.set(x, 0.02, 0);
      this.boardGroup.add(border);
    }

    const portalPosition = runtime.pathPoints[0];
    this.portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.055, 8, 32),
      new THREE.MeshStandardMaterial({
        color: '#b38cff',
        emissive: '#7c3aed',
        emissiveIntensity: 2,
        roughness: 0.25,
      }),
    );
    this.portalRing.rotation.x = Math.PI / 2;
    this.portalRing.position.set(portalPosition.x, 0.18, portalPosition.z);
    this.boardGroup.add(this.portalRing);
    const portalLight = new THREE.PointLight('#9b6cff', 2.2, 3.5);
    portalLight.position.set(portalPosition.x, 0.65, portalPosition.z);
    this.boardGroup.add(portalLight);

    const corePosition = runtime.pathPoints[runtime.pathPoints.length - 1];
    const coreGroup = new THREE.Group();
    coreGroup.position.set(corePosition.x, 0, corePosition.z);
    const coreBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.64, 0.24, 6),
      material('#183d38', '#1d6b5d', 0.35),
    );
    coreBase.position.y = 0.14;
    coreBase.castShadow = true;
    coreGroup.add(coreBase);
    this.coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshStandardMaterial({
        color: '#8cf8e4',
        emissive: '#2dd4bf',
        emissiveIntensity: 1.8,
        roughness: 0.2,
        metalness: 0.25,
      }),
    );
    this.coreCrystal.position.y = 0.78;
    this.coreCrystal.castShadow = true;
    coreGroup.add(this.coreCrystal);
    this.coreRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.035, 8, 32),
      new THREE.MeshBasicMaterial({ color: '#55e6d4', transparent: true, opacity: 0.72 }),
    );
    this.coreRing.rotation.x = Math.PI / 2;
    this.coreRing.position.y = 0.38;
    coreGroup.add(this.coreRing);
    this.coreLight = new THREE.PointLight('#55e6d4', 2.4, 4);
    this.coreLight.position.y = 0.9;
    coreGroup.add(this.coreLight);
    this.boardGroup.add(coreGroup);

    this.resize();
  }

  private addAtmosphere(): void {
    let seed = 41;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const positions = new Float32Array(240 * 3);
    for (let index = 0; index < 240; index += 1) {
      positions[index * 3] = (random() - 0.5) * 28;
      positions[index * 3 + 1] = random() * 7 + 0.4;
      positions[index * 3 + 2] = (random() - 0.5) * 22;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: '#77d9c2', size: 0.035, transparent: true, opacity: 0.42 }),
    );
    this.scene.add(stars);
  }

  private pickCell(event: PointerEvent | MouseEvent): Cell | null {
    if (!this.runtime) return null;
    const map = this.runtime.definition;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const point = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, point)) return null;
    const halfWidth = (map.gridCols * CELL_SIZE) / 2;
    const halfDepth = (map.gridRows * CELL_SIZE) / 2;
    if (Math.abs(point.x) > halfWidth || Math.abs(point.z) > halfDepth) return null;
    const cell = worldToCell({ x: point.x, z: point.z }, map);
    return isInsideGrid(cell, map) ? cell : null;
  }

  private updateHover(): void {
    if (!this.hoverCell || !this.state || !this.runtime) {
      this.hoverGroup.visible = false;
      return;
    }
    const map = this.runtime.definition;
    const position = cellToWorld(this.hoverCell, map);
    const error = getBuildError(this.state, this.selectedKind, this.hoverCell);
    const color = error ? '#ff6b7f' : TURRETS[this.selectedKind].color;
    this.hoverGroup.position.set(position.x, 0, position.z);
    this.hoverGroup.visible = true;
    (this.hoverTile.material as THREE.MeshBasicMaterial).color.set(color);
    (this.hoverRing.material as THREE.MeshBasicMaterial).color.set(color);
    const range = error ? CELL_SIZE * 0.55 : TURRETS[this.selectedKind].range;
    this.hoverRing.scale.set(range, range, range);
  }

  setSelectedKind(kind: TurretKind): void {
    this.selectedKind = kind;
    this.updateHover();
    this.options.onHover(this.hoverCell);
  }

  refreshHover(): void {
    this.updateHover();
    this.options.onHover(this.hoverCell);
  }

  setMap(mapId: string): void {
    this.runtime = getMapRuntime(mapId);
    this.buildBoard(this.runtime);
    this.hoverCell = null;
    this.hoverGroup.visible = false;
  }

  handleEvents(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'shot') this.addShotEffect(event);
      if (event.type === 'kill') this.addKillEffect(event.position, event.kind);
      if (event.type === 'leak') this.addLeakEffect(event.position);
    }
  }

  private addShotEffect(event: Extract<GameEvent, { type: 'shot' }>): void {
    const color = TURRETS[event.kind].color;
    const from = new THREE.Vector3(event.from.x, 0.72, event.from.z);
    const to = new THREE.Vector3(event.to.x, 0.48, event.to.z);
    if (event.kind === 'mortar') {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
      );
      shell.position.copy(from);
      this.scene.add(shell);
      this.effects.push({
        object: shell,
        materials: [shell.material as THREE.Material],
        life: 0.24,
        maxLife: 0.24,
        from,
        to,
      });
    } else {
      const midpoint = from.clone().lerp(to, 0.5);
      midpoint.y += event.kind === 'cryo' ? 0.12 : 0.28;
      const curve = new THREE.QuadraticBezierCurve3(from, midpoint, to);
      const beam = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 12, event.kind === 'cryo' ? 0.035 : 0.022, 6, false),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 }),
      );
      this.scene.add(beam);
      this.effects.push({
        object: beam,
        materials: [beam.material as THREE.Material],
        life: event.kind === 'cryo' ? 0.2 : 0.12,
        maxLife: event.kind === 'cryo' ? 0.2 : 0.12,
      });
    }
    const impact = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.16, 20),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    impact.rotation.x = -Math.PI / 2;
    impact.position.set(to.x, 0.13, to.z);
    this.scene.add(impact);
    this.effects.push({
      object: impact,
      materials: [impact.material as THREE.Material],
      life: 0.28,
      maxLife: 0.28,
      growth: 2.8,
    });
  }

  private addKillEffect(position: Vec2, kind: EnemyKind): void {
    const color = ENEMY_COLORS[kind];
    for (let index = 0; index < 9; index += 1) {
      const particle = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.065 + (index % 3) * 0.018),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
      );
      particle.position.set(position.x, 0.48, position.z);
      this.scene.add(particle);
      const angle = (index / 9) * Math.PI * 2;
      this.effects.push({
        object: particle,
        materials: [particle.material as THREE.Material],
        life: 0.62,
        maxLife: 0.62,
        velocity: new THREE.Vector3(Math.cos(angle) * 0.85, 1.1 + (index % 2) * 0.35, Math.sin(angle) * 0.85),
      });
    }
  }

  private addLeakEffect(position: Vec2): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.25, 0.34, 32),
      new THREE.MeshBasicMaterial({ color: '#ff6b7f', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(position.x, 0.16, position.z);
    this.scene.add(ring);
    this.effects.push({ object: ring, materials: [ring.material as THREE.Material], life: 0.55, maxLife: 0.55, growth: 3.5 });
  }

  private createTurretVisual(turret: Turret, map: MapDefinition): TurretVisual {
    const definition = TURRETS[turret.kind];
    const group = new THREE.Group();
    const position = cellToWorld(turret.cell, map);
    group.position.set(position.x, 0, position.z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.45, 0.2, 8),
      material('#193b35', '#1c4b40', 0.25),
    );
    base.position.y = 0.13;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.035, 8, 24),
      new THREE.MeshStandardMaterial({ color: definition.color, emissive: definition.color, emissiveIntensity: 1.2, roughness: 0.3 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.27;
    group.add(ring);
    const head = new THREE.Group();
    head.position.y = 0.5;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.28, 0.48),
      material('#24473f', definition.color, 0.18),
    );
    housing.castShadow = true;
    head.add(housing);
    if (turret.kind === 'mortar') {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.15, 0.7, 8),
        material('#5b5140', definition.color, 0.28),
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.08, 0.38);
      barrel.castShadow = true;
      head.add(barrel);
    } else if (turret.kind === 'cryo') {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2, 0),
        new THREE.MeshStandardMaterial({ color: definition.color, emissive: definition.color, emissiveIntensity: 1.5, roughness: 0.2 }),
      );
      crystal.position.set(0, 0.22, 0.06);
      head.add(crystal);
      const barrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 0.62),
        material('#414565', definition.color, 0.35),
      );
      barrel.position.set(0, 0, 0.36);
      head.add(barrel);
    } else {
      const barrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.13, 0.72),
        material('#27534b', definition.color, 0.4),
      );
      barrel.position.set(0, 0.02, 0.4);
      barrel.castShadow = true;
      head.add(barrel);
      const barrelTip = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.2, 0.12),
        new THREE.MeshStandardMaterial({ color: definition.color, emissive: definition.color, emissiveIntensity: 1.4 }),
      );
      barrelTip.position.set(0, 0.02, 0.78);
      head.add(barrelTip);
    }
    group.add(head);
    this.scene.add(group);
    return { group, head, ring, kind: turret.kind };
  }

  private createEnemyVisual(enemy: Enemy): EnemyVisual {
    const group = new THREE.Group();
    const color = ENEMY_COLORS[enemy.kind];
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.28,
        roughness: 0.38,
        metalness: 0.05,
        transparent: true,
        opacity: 0.96,
      }),
    );
    body.position.y = 0.38;
    body.scale.y = 0.76;
    body.castShadow = true;
    group.add(body);
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: '#07110f' });
    for (const x of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMaterial);
      eye.position.set(x, 0.46, 0.28);
      group.add(eye);
    }
    const healthBackground = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#071510', transparent: true, opacity: 0.85, depthTest: false }));
    healthBackground.position.set(0, 0.94, 0);
    healthBackground.scale.set(0.76, 0.075, 1);
    healthBackground.renderOrder = 20;
    group.add(healthBackground);
    const healthFill = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#b6f36a', transparent: true, opacity: 1, depthTest: false }));
    healthFill.center.set(0, 0.5);
    healthFill.position.set(-0.35, 0.94, 0.01);
    healthFill.scale.set(0.7, 0.045, 1);
    healthFill.renderOrder = 21;
    group.add(healthFill);
    const scale = ENEMY_SCALES[enemy.kind];
    group.scale.setScalar(scale);
    this.scene.add(group);
    return { group, body, healthFill, healthBackground, kind: enemy.kind };
  }

  private syncTurrets(state: GameState, delta: number): void {
    if (!this.runtime) return;
    const map = this.runtime.definition;
    const activeIds = new Set(state.turrets.map((turret) => turret.id));
    for (const [id, visual] of this.turretVisuals) {
      if (!activeIds.has(id)) {
        this.scene.remove(visual.group);
        this.disposeObject(visual.group);
        this.turretVisuals.delete(id);
      }
    }
    for (const turret of state.turrets) {
      let visual = this.turretVisuals.get(turret.id);
      if (!visual) {
        visual = this.createTurretVisual(turret, map);
        this.turretVisuals.set(turret.id, visual);
      }
      const origin = cellToWorld(turret.cell, map);
      const definition = TURRETS[turret.kind];
      const target = state.enemies
        .filter((enemy) => {
          const position = getPathPosition(enemy.distance, this.runtime!).position;
          return Math.hypot(origin.x - position.x, origin.z - position.z) <= definition.range;
        })
        .sort((a, b) => b.distance - a.distance)[0];
      if (target) {
        const position = getPathPosition(target.distance, this.runtime!).position;
        const desired = Math.atan2(position.x - origin.x, position.z - origin.z);
        const difference = Math.atan2(Math.sin(desired - visual.head.rotation.y), Math.cos(desired - visual.head.rotation.y));
        visual.head.rotation.y += difference * Math.min(1, delta * 14);
      }
      visual.ring.rotation.z += delta * (turret.kind === 'cryo' ? 1.8 : 0.65);
      visual.head.position.y = 0.5 + Math.sin(this.elapsed * 3 + turret.id) * 0.018;
    }
  }

  private syncEnemies(state: GameState): void {
    if (!this.runtime) return;
    const activeIds = new Set(state.enemies.map((enemy) => enemy.id));
    for (const [id, visual] of this.enemyVisuals) {
      if (!activeIds.has(id)) {
        this.scene.remove(visual.group);
        this.disposeObject(visual.group);
        this.enemyVisuals.delete(id);
      }
    }
    for (const enemy of state.enemies) {
      let visual = this.enemyVisuals.get(enemy.id);
      if (!visual) {
        visual = this.createEnemyVisual(enemy);
        this.enemyVisuals.set(enemy.id, visual);
      }
      const path = getPathPosition(enemy.distance, this.runtime);
      const bob = Math.sin(this.elapsed * 5 + enemy.id * 0.7) * 0.045;
      visual.group.position.set(path.position.x, 0.04 + bob, path.position.z);
      visual.group.rotation.y = path.angle;
      visual.body.scale.y = 0.76 + Math.sin(this.elapsed * 6 + enemy.id) * 0.055;
      const ratio = Math.max(0, enemy.hp / enemy.maxHp);
      visual.healthFill.scale.x = 0.7 * ratio;
      visual.healthFill.material.color.set(ratio > 0.5 ? '#b6f36a' : ratio > 0.25 ? '#ffbf69' : '#ff6b7f');
      visual.healthFill.visible = ratio < 0.999;
      visual.healthBackground.visible = ratio < 0.999;
      if (state.time < enemy.slowUntil) {
        (visual.body.material as THREE.MeshStandardMaterial).emissive.set('#b39dff');
        (visual.body.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.75;
      } else {
        (visual.body.material as THREE.MeshStandardMaterial).emissive.set(ENEMY_COLORS[enemy.kind]);
        (visual.body.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.28;
      }
    }
  }

  private updateEffects(delta: number): void {
    for (let index = this.effects.length - 1; index >= 0; index -= 1) {
      const effect = this.effects[index];
      effect.life -= delta;
      if (effect.from && effect.to) {
        const progress = 1 - Math.max(0, effect.life) / effect.maxLife;
        effect.object.position.lerpVectors(effect.from, effect.to, progress);
        effect.object.position.y += Math.sin(progress * Math.PI) * 0.8;
      }
      if (effect.velocity) {
        effect.object.position.addScaledVector(effect.velocity, delta);
        effect.velocity.y -= delta * 2.8;
      }
      if (effect.growth) {
        const scale = 1 + (1 - Math.max(0, effect.life) / effect.maxLife) * effect.growth;
        effect.object.scale.setScalar(scale);
      }
      const opacity = Math.max(0, effect.life / effect.maxLife);
      for (const effectMaterial of effect.materials) effectMaterial.opacity = opacity;
      if (effect.life <= 0) {
        this.scene.remove(effect.object);
        this.disposeObject(effect.object);
        this.effects.splice(index, 1);
      }
    }
  }

  reset(): void {
    for (const visual of this.turretVisuals.values()) {
      this.scene.remove(visual.group);
      this.disposeObject(visual.group);
    }
    for (const visual of this.enemyVisuals.values()) {
      this.scene.remove(visual.group);
      this.disposeObject(visual.group);
    }
    for (const effect of this.effects) {
      this.scene.remove(effect.object);
      this.disposeObject(effect.object);
    }
    this.turretVisuals.clear();
    this.enemyVisuals.clear();
    this.effects.length = 0;
    this.hoverCell = null;
    this.hoverGroup.visible = false;
    this.state = null;
  }

  render(state: GameState, selectedKind: TurretKind, delta: number): void {
    if (this.runtime?.definition.id !== state.mapId) {
      this.setMap(state.mapId);
    }
    this.state = state;
    this.selectedKind = selectedKind;
    this.elapsed += delta;
    this.syncTurrets(state, delta);
    this.syncEnemies(state);
    this.updateHover();
    this.updateEffects(delta);
    if (this.coreCrystal) {
      this.coreCrystal.rotation.y += delta * 0.8;
      this.coreCrystal.position.y = 0.78 + Math.sin(this.elapsed * 2.4) * 0.07;
    }
    if (this.coreRing) {
      this.coreRing.rotation.z += delta * 0.45;
    }
    if (this.coreLight) {
      this.coreLight.intensity = 2.1 + Math.sin(this.elapsed * 3) * 0.35;
    }
    if (this.portalRing) {
      this.portalRing.rotation.z += delta * 0.7;
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize(): void {
    if (!this.runtime) return;
    const map = this.runtime.definition;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const boardWidth = map.gridCols * CELL_SIZE;
    const boardDepth = map.gridRows * CELL_SIZE;
    const viewHeight = Math.max(boardDepth + 3.5, (boardWidth + 3.5) / aspect);
    this.camera.left = (-viewHeight * aspect) / 2;
    this.camera.right = (viewHeight * aspect) / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const childMaterial of materials) childMaterial.dispose();
      } else if (child instanceof THREE.Sprite) {
        child.material.dispose();
      }
    });
  }

  dispose(): void {
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('click', this.handleClick);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

