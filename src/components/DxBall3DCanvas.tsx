import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BRICK_PALETTE,
  buildLevelBricks,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  INITIAL_LIVES_PER_LEVEL,
  LEVELS,
  POINTS_PER_BRICK_HIT,
} from '../game/levels';
import { soundEngine } from '../game/sound';
import type {
  AlienPowerType,
  Ball,
  Brick,
  FloatingScore,
  FpsLimitOption,
  GameStatus,
  GreenAlien,
  HudSnapshot,
  LaserBolt,
  Paddle,
  Particle,
  PlayerCount,
  PlayerId,
  PowerUp,
  PowerUpType,
  ShockwaveRing,
} from '../game/types';

interface DxBall3DCanvasProps {
  status: GameStatus;
  playerCount: PlayerCount;
  levelIndex: number;
  runNonce: number;
  fpsLimit: FpsLimitOption;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLevelWon: (
    finalScore: number,
    p1Score: number,
    p2Score: number,
    livesLeft: number
  ) => void;
  onGameOver: (finalScore: number, p1Score: number, p2Score: number) => void;
}

const WALL_SIZE = 14;
const PADDLE_BASE_Y = CANVAS_HEIGHT - 44;
const PADDLE_MIN_Y = CANVAS_HEIGHT - 78;
const PADDLE_MAX_Y = CANVAS_HEIGHT - 28;
const PADDLE_HEIGHT = 16;
const BALL_RADIUS = 8;
const KEYBOARD_PADDLE_SPEED_X = 720;
const KEYBOARD_PADDLE_SPEED_Y = 260;
const FIXED_DT = 1 / 120;
const ALIEN_SPAWN_INTERVAL = 10;

// Logical -> 3D World coordinate mapping (centered at 0,0,0)
const WORLD_SCALE = 1 / 40; // 960px -> 24u, 600px -> 15u
const HALF_W = (CANVAS_WIDTH * WORLD_SCALE) / 2; // 12
const HALF_D = (CANVAS_HEIGHT * WORLD_SCALE) / 2; // 7.5
const toWorldX = (lx: number) => (lx - CANVAS_WIDTH / 2) * WORLD_SCALE;
const toWorldZ = (ly: number) => (ly - CANVAS_HEIGHT / 2) * WORLD_SCALE;

const MAX_BRICK_INSTANCES = 120;
const MAX_PARTICLE_INSTANCES = 220;
const MAX_BALL_SLOTS = 6;
const MAX_LASER_SLOTS = 16;
const MAX_POWERUP_SLOTS = 6;
const MAX_RING_SLOTS = 4;

// Pre-allocated zero-GC math helpers
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _projVec = new THREE.Vector3();
const _whiteColor = new THREE.Color(0xffffff);

const POWERUP_META: Record<
  PowerUpType,
  { label: string; hex: number; cssBg: string; cssText: string }
> = {
  EXPAND: { label: '+GENİŞ', hex: 0x0284c7, cssBg: '#0284C7', cssText: '#F0F9FF' },
  MULTIBALL: { label: '3x TOP', hex: 0x059669, cssBg: '#059669', cssText: '#ECFDF5' },
  FIREBALL: { label: 'ATEŞ', hex: 0xea580c, cssBg: '#EA580C', cssText: '#FFF7ED' },
  SLOW: { label: 'YAVAŞ', hex: 0x7c3aed, cssBg: '#7C3AED', cssText: '#F5F3FF' },
};

const ALIEN_POWER_LABELS: Record<AlienPowerType, string> = {
  TRIPLE_FIREBALL: 'ÜÇLÜ ATEŞ TOPU',
  LASER_MEGA_PADDLE: 'LAZERLİ DEV RAKET',
  PLASMA_NOVA_LIFE: 'PLAZMA ŞOK +1 HAK',
  SAFETY_SHIELD: 'ALTIN GÜVENLİK KALKANI',
};

const ALIEN_POWER_CYCLE: AlienPowerType[] = [
  'TRIPLE_FIREBALL',
  'LASER_MEGA_PADDLE',
  'PLASMA_NOVA_LIFE',
  'SAFETY_SHIELD',
];

function createPaddle(playerId: PlayerId, x: number, width: number): Paddle {
  return {
    playerId,
    x,
    y: PADDLE_BASE_Y,
    baseY: PADDLE_BASE_Y,
    width,
    baseWidth: width,
    height: PADDLE_HEIGHT,
    targetWidth: width,
    expandTimer: 0,
    laserTimer: 0,
    laserCooldown: 0,
  };
}

function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;

  g.fillStyle = '#0B1324';
  g.fillRect(0, 0, 512, 512);

  // Subtle brushed slate variation
  g.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(512, i);
    g.stroke();
  }

  g.fillStyle = 'rgba(56, 189, 248, 0.14)';
  for (let x = 0; x <= 512; x += 64) {
    for (let y = 0; y <= 512; y += 64) {
      g.fillRect(x - 2, y - 2, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

export const DxBall3DCanvas: React.FC<DxBall3DCanvasProps> = ({
  status,
  playerCount,
  levelIndex,
  runNonce,
  fpsLimit,
  onHudUpdate,
  onLevelWon,
  onGameOver,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const statusRef = useRef<GameStatus>(status);
  statusRef.current = status;

  const playerCountRef = useRef<PlayerCount>(playerCount);
  playerCountRef.current = playerCount;

  const fpsLimitRef = useRef<FpsLimitOption>(fpsLimit);
  fpsLimitRef.current = fpsLimit;

  const callbacksRef = useRef({ onHudUpdate, onLevelWon, onGameOver });
  callbacksRef.current = { onHudUpdate, onLevelWon, onGameOver };

  const simRef = useRef<{
    p1Score: number;
    p2Score: number;
    p1Lives: number;
    p2Lives: number;
    combo: number;
    bricks: Brick[];
    totalBricksInLevel: number;
    paddles: Paddle[];
    balls: Ball[];
    powerUps: PowerUp[];
    lasers: LaserBolt[];
    shockwaves: ShockwaveRing[];
    particles: Particle[];
    floatingScores: FloatingScore[];
    alien: GreenAlien;
    alienSpawnTimer: number;
    alienPowerCursor: number;
    lastAlienPowerLabel: string | null;
    alienBannerTimer: number;
    nextBallId: number;
    nextPowerUpId: number;
    fireballTimer: number;
    slowTimer: number;
    shieldTimer: number;
    keys: {
      w: boolean;
      a: boolean;
      s: boolean;
      d: boolean;
      up: boolean;
      left: boolean;
      down: boolean;
      right: boolean;
    };
    levelCompleted: boolean;
    gameOverTriggered: boolean;
    shakeTime: number;
    visualClock: number;
    measuredFps: number;
  }>({
    p1Score: 0,
    p2Score: 0,
    p1Lives: INITIAL_LIVES_PER_LEVEL,
    p2Lives: INITIAL_LIVES_PER_LEVEL,
    combo: 0,
    bricks: [],
    totalBricksInLevel: 0,
    paddles: [createPaddle(1, (CANVAS_WIDTH - 132) / 2, 132)],
    balls: [],
    powerUps: [],
    lasers: [],
    shockwaves: [],
    particles: [],
    floatingScores: [],
    alien: {
      active: false,
      x: -60,
      y: 310,
      baseY: 310,
      width: 52,
      height: 36,
      vx: 140,
      phase: 0,
      pulse: 0,
    },
    alienSpawnTimer: 0,
    alienPowerCursor: Math.floor(Math.random() * ALIEN_POWER_CYCLE.length),
    lastAlienPowerLabel: null,
    alienBannerTimer: 0,
    nextBallId: 1,
    nextPowerUpId: 1,
    fireballTimer: 0,
    slowTimer: 0,
    shieldTimer: 0,
    keys: {
      w: false,
      a: false,
      s: false,
      d: false,
      up: false,
      left: false,
      down: false,
      right: false,
    },
    levelCompleted: false,
    gameOverTriggered: false,
    shakeTime: 0,
    visualClock: 0,
    measuredFps: 60,
  });

  const prevInitKeyRef = useRef<string>('');
  const carryScoresRef = useRef<{ p1: number; p2: number }>({ p1: 0, p2: 0 });

  // Reset / Initialize level state
  useEffect(() => {
    const initKey = `${playerCount}:${levelIndex}:${runNonce}`;
    if (prevInitKeyRef.current === initKey) return;

    const prevParts = prevInitKeyRef.current.split(':');
    const isFreshRun =
      prevInitKeyRef.current === '' ||
      prevParts[0] !== String(playerCount) ||
      prevParts[2] !== String(runNonce) ||
      levelIndex === 0;

    prevInitKeyRef.current = initKey;

    const level = LEVELS[levelIndex] ?? LEVELS[0];
    const bricks = buildLevelBricks(level);
    const paddleWidth =
      playerCount === 2 ? Math.max(98, Math.round(level.paddleWidth * 0.84)) : level.paddleWidth;

    if (isFreshRun) {
      carryScoresRef.current = { p1: 0, p2: 0 };
    } else {
      carryScoresRef.current = {
        p1: simRef.current.p1Score,
        p2: simRef.current.p2Score,
      };
    }

    const sim = simRef.current;
    sim.p1Score = carryScoresRef.current.p1;
    sim.p2Score = carryScoresRef.current.p2;
    sim.p1Lives = INITIAL_LIVES_PER_LEVEL;
    sim.p2Lives = playerCount === 2 ? INITIAL_LIVES_PER_LEVEL : 0;
    sim.combo = 0;
    sim.bricks = bricks;
    sim.totalBricksInLevel = bricks.length;

    if (playerCount === 2) {
      const p1X = Math.round(CANVAS_WIDTH * 0.28 - paddleWidth / 2);
      const p2X = Math.round(CANVAS_WIDTH * 0.72 - paddleWidth / 2);
      const p1 = createPaddle(1, p1X, paddleWidth);
      const p2 = createPaddle(2, p2X, paddleWidth);
      sim.paddles = [p1, p2];
      sim.balls = [
        {
          id: 1,
          owner: 1,
          x: p1.x + p1.width / 2,
          y: p1.y - BALL_RADIUS - 1,
          vx: 0,
          vy: 0,
          radius: BALL_RADIUS,
          speed: level.ballSpeed,
          stuckToPaddle: true,
          paddleOffset: 0,
          fireball: false,
          trail: [],
        },
        {
          id: 2,
          owner: 2,
          x: p2.x + p2.width / 2,
          y: p2.y - BALL_RADIUS - 1,
          vx: 0,
          vy: 0,
          radius: BALL_RADIUS,
          speed: level.ballSpeed,
          stuckToPaddle: true,
          paddleOffset: 0,
          fireball: false,
          trail: [],
        },
      ];
      sim.nextBallId = 3;
    } else {
      const p1X = Math.round((CANVAS_WIDTH - paddleWidth) / 2);
      const p1 = createPaddle(1, p1X, paddleWidth);
      sim.paddles = [p1];
      sim.balls = [
        {
          id: 1,
          owner: 1,
          x: p1.x + p1.width / 2,
          y: p1.y - BALL_RADIUS - 1,
          vx: 0,
          vy: 0,
          radius: BALL_RADIUS,
          speed: level.ballSpeed,
          stuckToPaddle: true,
          paddleOffset: 0,
          fireball: false,
          trail: [],
        },
      ];
      sim.nextBallId = 2;
    }

    sim.powerUps = [];
    sim.lasers = [];
    sim.shockwaves = [];
    sim.particles = [];
    sim.floatingScores = [];
    sim.alien.active = false;
    sim.alienSpawnTimer = 0;
    sim.lastAlienPowerLabel = null;
    sim.alienBannerTimer = 0;
    sim.nextPowerUpId = 1;
    sim.fireballTimer = 0;
    sim.slowTimer = 0;
    sim.shieldTimer = 0;
    sim.levelCompleted = false;
    sim.gameOverTriggered = false;
    sim.shakeTime = 0;

    callbacksRef.current.onHudUpdate({
      playerCount,
      score: sim.p1Score + sim.p2Score,
      p1Score: sim.p1Score,
      p2Score: sim.p2Score,
      lives: sim.p1Lives + sim.p2Lives,
      p1Lives: sim.p1Lives,
      p2Lives: sim.p2Lives,
      levelIndex,
      totalLevels: LEVELS.length,
      levelName: level.name,
      remainingBricks: bricks.length,
      totalBricksInLevel: bricks.length,
      ballAttached: true,
      fps: sim.measuredFps,
      alienActive: false,
      alienCountdown: ALIEN_SPAWN_INTERVAL,
      lastAlienPowerLabel: null,
      activeEffects: {
        expandRemaining: 0,
        fireballRemaining: 0,
        slowRemaining: 0,
        laserRemaining: 0,
        shieldRemaining: 0,
      },
    });
  }, [playerCount, levelIndex, runNonce]);

  // Keyboard bindings (WASD + Arrow keys + Space)
  useEffect(() => {
    const launchForOwner = (targetOwner: PlayerId | 'all') => {
      if (statusRef.current !== 'PLAYING') return;
      const sim = simRef.current;
      const level = LEVELS[levelIndex] ?? LEVELS[0];
      let launched = false;

      sim.balls.forEach((ball) => {
        if (ball.stuckToPaddle && (targetOwner === 'all' || ball.owner === targetOwner)) {
          ball.stuckToPaddle = false;
          const speed = sim.slowTimer > 0 ? level.ballSpeed * 0.78 : level.ballSpeed;
          ball.speed = speed;
          const dirBias = ball.owner === 1 ? 1 : -1;
          const angle = dirBias * (0.28 + Math.random() * 0.16);
          ball.vx = speed * Math.sin(angle);
          ball.vy = -speed * Math.cos(angle);
          launched = true;
        }
      });

      if (launched) {
        soundEngine.playPaddleHit();
        return;
      }

      sim.paddles.forEach((paddle) => {
        if (
          (targetOwner === 'all' || paddle.playerId === targetOwner) &&
          paddle.laserTimer > 0 &&
          paddle.laserCooldown <= 0
        ) {
          sim.lasers.push(
            {
              owner: paddle.playerId,
              x: paddle.x + 12,
              y: paddle.y - 10,
              vy: -740,
              width: 4,
              height: 16,
            },
            {
              owner: paddle.playerId,
              x: paddle.x + paddle.width - 16,
              y: paddle.y - 10,
              vy: -740,
              width: 4,
              height: 16,
            }
          );
          paddle.laserCooldown = 0.22;
          soundEngine.playLaserShoot();
        }
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'a') {
        simRef.current.keys.a = true;
      } else if (k === 'd') {
        simRef.current.keys.d = true;
      } else if (k === 'w') {
        simRef.current.keys.w = true;
        if (statusRef.current === 'PLAYING') {
          launchForOwner(playerCountRef.current === 2 ? 1 : 'all');
        }
      } else if (k === 's') {
        simRef.current.keys.s = true;
      } else if (e.key === 'ArrowLeft') {
        if (statusRef.current === 'PLAYING') e.preventDefault();
        simRef.current.keys.left = true;
      } else if (e.key === 'ArrowRight') {
        if (statusRef.current === 'PLAYING') e.preventDefault();
        simRef.current.keys.right = true;
      } else if (e.key === 'ArrowUp') {
        if (statusRef.current === 'PLAYING') e.preventDefault();
        simRef.current.keys.up = true;
        if (statusRef.current === 'PLAYING') {
          launchForOwner(playerCountRef.current === 2 ? 2 : 'all');
        }
      } else if (e.key === 'ArrowDown') {
        if (statusRef.current === 'PLAYING') e.preventDefault();
        simRef.current.keys.down = true;
      } else if (e.key === ' ') {
        if (statusRef.current === 'PLAYING') {
          e.preventDefault();
          launchForOwner('all');
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'a') simRef.current.keys.a = false;
      else if (k === 'd') simRef.current.keys.d = false;
      else if (k === 'w') simRef.current.keys.w = false;
      else if (k === 's') simRef.current.keys.s = false;
      else if (e.key === 'ArrowLeft') simRef.current.keys.left = false;
      else if (e.key === 'ArrowRight') simRef.current.keys.right = false;
      else if (e.key === 'ArrowUp') simRef.current.keys.up = false;
      else if (e.key === 'ArrowDown') simRef.current.keys.down = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [levelIndex]);

  // Three.js WebGL scene setup, pooled meshes, and zero-GC 60–120fps loop
  useEffect(() => {
    const mount = mountRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!mount) return;
    const overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;

    // 1. Software WebGL probe per Three.js skill
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090e1a);
    scene.fog = new THREE.FogExp2(0x090e1a, 0.014);

    // Studio environment reflection map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, 960 / 600, 0.5, 100);
    camera.position.set(0, 17.5, 13.6);
    camera.lookAt(0, 0, 0.5);

    const syncSize = () => {
      const w = mount.clientWidth || 960;
      const h = mount.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(mount);

    // 2. Three-Point Studio Lighting
    const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.2);
    keyLight.position.set(5, 18, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.95);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-8, 10, -12);
    scene.add(rimLight);

    // 3. Arena Floor & Brushed Steel 3D Walls
    const disposables: Array<{ dispose: () => void }> = [envTex];
    const floorTex = createFloorGridTexture(renderer.capabilities.getMaxAnisotropy());
    disposables.push(floorTex);

    const floorGeo = new THREE.PlaneGeometry(24, 15.2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.25,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    disposables.push(floorGeo, floorMat);

    // Outer metallic deck skirt
    const skirtGeo = new THREE.BoxGeometry(25.4, 0.6, 16.4);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0x162032,
      roughness: 0.45,
      metalness: 0.7,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.y = -0.32;
    scene.add(skirtMesh);
    disposables.push(skirtGeo, skirtMat);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.28,
      metalness: 0.82,
    });
    const neonTrimMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.3,
    });
    disposables.push(wallMat, neonTrimMat);

    const wallThickness = WALL_SIZE * WORLD_SCALE;
    const wallTopGeo = new THREE.BoxGeometry(24 + wallThickness * 2, 0.55, wallThickness);
    const wallTop = new THREE.Mesh(wallTopGeo, wallMat);
    wallTop.position.set(0, 0.275, -HALF_D + wallThickness / 2);
    wallTop.castShadow = true;
    wallTop.receiveShadow = true;
    scene.add(wallTop);

    const wallSideGeo = new THREE.BoxGeometry(wallThickness, 0.55, 15);
    const wallLeft = new THREE.Mesh(wallSideGeo, wallMat);
    wallLeft.position.set(-HALF_W + wallThickness / 2, 0.275, 0);
    wallLeft.castShadow = true;
    wallLeft.receiveShadow = true;
    scene.add(wallLeft);

    const wallRight = new THREE.Mesh(wallSideGeo, wallMat);
    wallRight.position.set(HALF_W - wallThickness / 2, 0.275, 0);
    wallRight.castShadow = true;
    wallRight.receiveShadow = true;
    scene.add(wallRight);

    const trimTopGeo = new THREE.BoxGeometry(23.4, 0.08, 0.08);
    const trimTop = new THREE.Mesh(trimTopGeo, neonTrimMat);
    trimTop.position.set(0, 0.56, -HALF_D + wallThickness);
    scene.add(trimTop);

    const trimSideGeo = new THREE.BoxGeometry(0.08, 0.08, 14.6);
    const trimLeft = new THREE.Mesh(trimSideGeo, neonTrimMat);
    trimLeft.position.set(-HALF_W + wallThickness, 0.56, 0);
    scene.add(trimLeft);

    const trimRight = new THREE.Mesh(trimSideGeo, neonTrimMat);
    trimRight.position.set(HALF_W - wallThickness, 0.56, 0);
    scene.add(trimRight);
    disposables.push(wallTopGeo, wallSideGeo, trimTopGeo, trimSideGeo);

    // Bottom Safety Shield 3D Energy Beam
    const shieldGeo = new THREE.CylinderGeometry(0.09, 0.09, 23.2, 12);
    shieldGeo.rotateZ(Math.PI / 2);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.0,
      transparent: true,
      opacity: 0.9,
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.position.set(0, 0.24, toWorldZ(CANVAS_HEIGHT - 10));
    shieldMesh.visible = false;
    scene.add(shieldMesh);
    disposables.push(shieldGeo, shieldMat);

    // 4. Instanced 3D Beveled Bricks (1 single draw call for all bricks!)
    const brickShape = new THREE.Shape();
    brickShape.moveTo(-0.46, -0.42);
    brickShape.lineTo(0.46, -0.42);
    brickShape.quadraticCurveTo(0.5, -0.42, 0.5, -0.34);
    brickShape.lineTo(0.5, 0.34);
    brickShape.quadraticCurveTo(0.5, 0.42, 0.46, 0.42);
    brickShape.lineTo(-0.46, 0.42);
    brickShape.quadraticCurveTo(-0.5, 0.42, -0.5, 0.34);
    brickShape.lineTo(-0.5, -0.34);
    brickShape.quadraticCurveTo(-0.5, -0.42, -0.46, -0.42);

    const brickGeo = new THREE.ExtrudeGeometry(brickShape, {
      depth: 0.85,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    brickGeo.center();
    brickGeo.rotateX(Math.PI / 2);

    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.26,
      metalness: 0.38,
    });
    const bricksMesh = new THREE.InstancedMesh(brickGeo, brickMat, MAX_BRICK_INSTANCES);
    bricksMesh.castShadow = !isSoftwareGl;
    bricksMesh.receiveShadow = true;
    bricksMesh.frustumCulled = false;
    bricksMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_BRICK_INSTANCES; i++) {
      bricksMesh.setColorAt(i, _whiteColor);
    }
    scene.add(bricksMesh);
    disposables.push(brickGeo, brickMat);

    // 5. Composite 3D Paddles (Blue P1 & Red P2, 7 parts each!)
    const buildPaddleGroup = (isBlue: boolean) => {
      const group = new THREE.Group();
      const primaryColor = isBlue ? 0x2563eb : 0xdc2626;
      const capColor = isBlue ? 0x38bdf8 : 0xfb7185;
      const emissiveColor = isBlue ? 0x0284c7 : 0xe11d48;

      const hullMat = new THREE.MeshStandardMaterial({
        color: primaryColor,
        roughness: 0.22,
        metalness: 0.78,
      });
      const capMat = new THREE.MeshStandardMaterial({
        color: capColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.75,
        roughness: 0.18,
        metalness: 0.5,
      });
      const railMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.15,
        metalness: 0.92,
      });
      const glowMat = new THREE.MeshBasicMaterial({
        color: capColor,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      disposables.push(hullMat, capMat, railMat, glowMat);

      const hullGeo = new THREE.BoxGeometry(1, 0.32, 0.42);
      const hull = new THREE.Mesh(hullGeo, hullMat);
      hull.position.y = 0.22;
      hull.castShadow = !isSoftwareGl;
      hull.receiveShadow = true;

      const capGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 14);
      const leftCap = new THREE.Mesh(capGeo, capMat);
      leftCap.position.set(-0.5, 0.22, 0);
      leftCap.castShadow = !isSoftwareGl;

      const rightCap = new THREE.Mesh(capGeo, capMat);
      rightCap.position.set(0.5, 0.22, 0);
      rightCap.castShadow = !isSoftwareGl;

      const railGeo = new THREE.BoxGeometry(1, 0.08, 0.14);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.4, -0.06);

      const turretGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.32, 8);
      turretGeo.rotateX(Math.PI / 2);
      const leftTurret = new THREE.Mesh(turretGeo, capMat);
      leftTurret.position.set(-0.35, 0.42, -0.2);
      leftTurret.visible = false;

      const rightTurret = new THREE.Mesh(turretGeo, capMat);
      rightTurret.position.set(0.35, 0.42, -0.2);
      rightTurret.visible = false;

      const shadowGeo = new THREE.PlaneGeometry(1.15, 0.72);
      shadowGeo.rotateX(-Math.PI / 2);
      const underGlow = new THREE.Mesh(shadowGeo, glowMat);
      underGlow.position.y = 0.025;

      disposables.push(hullGeo, capGeo, railGeo, turretGeo, shadowGeo);
      group.add(hull, leftCap, rightCap, rail, leftTurret, rightTurret, underGlow);
      scene.add(group);

      return { group, hull, leftCap, rightCap, rail, leftTurret, rightTurret, underGlow };
    };

    const p1Rig = buildPaddleGroup(true);
    const p2Rig = buildPaddleGroup(false);

    // 6. Composite 3D Green Alien UFO (8 parts)
    const alienGroup = new THREE.Group();
    const saucerMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      emissive: 0x15803d,
      emissiveIntensity: 0.4,
      roughness: 0.24,
      metalness: 0.72,
    });
    const alienSkinMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.1,
    });
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: 0xbbf7d0,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x052e16,
      roughness: 0.05,
      metalness: 0.2,
    });
    const antennaOrbMat = new THREE.MeshBasicMaterial({ color: 0xbef264 });
    const alienHaloMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    disposables.push(
      saucerMat,
      alienSkinMat,
      domeMat,
      eyeMat,
      antennaOrbMat,
      alienHaloMat
    );

    const saucerGeo = new THREE.CylinderGeometry(0.45, 0.72, 0.22, 20);
    const saucer = new THREE.Mesh(saucerGeo, saucerMat);
    saucer.castShadow = !isSoftwareGl;

    const rimGeo = new THREE.TorusGeometry(0.68, 0.07, 10, 24);
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, alienSkinMat);
    rim.position.y = -0.02;

    const headGeo = new THREE.SphereGeometry(0.28, 16, 12);
    const head = new THREE.Mesh(headGeo, alienSkinMat);
    head.position.y = 0.24;

    const eyeGeo = new THREE.SphereGeometry(0.065, 10, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.11, 0.28, 0.22);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.11, 0.28, 0.22);

    const domeGeo = new THREE.SphereGeometry(0.44, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.06;
    dome.renderOrder = 2;

    const stalkGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6);
    const stalkL = new THREE.Mesh(stalkGeo, alienSkinMat);
    stalkL.position.set(-0.14, 0.55, 0);
    stalkL.rotation.z = 0.35;
    const stalkR = new THREE.Mesh(stalkGeo, alienSkinMat);
    stalkR.position.set(0.14, 0.55, 0);
    stalkR.rotation.z = -0.35;

    const orbGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const orbL = new THREE.Mesh(orbGeo, antennaOrbMat);
    orbL.position.set(-0.19, 0.67, 0);
    const orbR = new THREE.Mesh(orbGeo, antennaOrbMat);
    orbR.position.set(0.19, 0.67, 0);

    const haloGeo = new THREE.RingGeometry(0.35, 0.72, 24);
    haloGeo.rotateX(-Math.PI / 2);
    const alienHalo = new THREE.Mesh(haloGeo, alienHaloMat);
    alienHalo.position.y = -0.58;

    disposables.push(
      saucerGeo,
      rimGeo,
      headGeo,
      eyeGeo,
      domeGeo,
      stalkGeo,
      orbGeo,
      haloGeo
    );
    alienGroup.add(
      saucer,
      rim,
      head,
      eyeL,
      eyeR,
      dome,
      stalkL,
      stalkR,
      orbL,
      orbR,
      alienHalo
    );
    alienGroup.visible = false;
    scene.add(alienGroup);

    // 7. Pooled 3D Balls + Aesthetic Angled Red Flame Cones (6 pre-allocated slots)
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS * WORLD_SCALE, 18, 14);
    const outerFlameGeo = new THREE.ConeGeometry(0.28, 1.35, 14, 1, true);
    outerFlameGeo.translate(0, 0.675, 0);
    outerFlameGeo.rotateX(Math.PI / 2); // Points along +Z in local space
    const innerFlameGeo = new THREE.ConeGeometry(0.14, 0.85, 12, 1, true);
    innerFlameGeo.translate(0, 0.425, 0);
    innerFlameGeo.rotateX(Math.PI / 2);

    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const blueBallMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.92,
    });
    const redBallMat = new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.92,
    });
    const fireBallMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xea580c,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.4,
    });
    disposables.push(
      ballGeo,
      outerFlameGeo,
      innerFlameGeo,
      outerFlameMat,
      innerFlameMat,
      blueBallMat,
      redBallMat,
      fireBallMat
    );

    const ballPool = Array.from({ length: MAX_BALL_SLOTS }).map(() => {
      const root = new THREE.Group();
      const sphere = new THREE.Mesh(ballGeo, blueBallMat);
      sphere.castShadow = !isSoftwareGl;

      const flameGroup = new THREE.Group();
      const outerCone = new THREE.Mesh(outerFlameGeo, outerFlameMat);
      const innerCone = new THREE.Mesh(innerFlameGeo, innerFlameMat);
      flameGroup.add(outerCone, innerCone);

      root.add(sphere, flameGroup);
      root.visible = false;
      scene.add(root);
      return { root, sphere, flameGroup };
    });

    // 8. Pooled 3D Flame & Debris Particles (1 InstancedMesh draw call)
    const particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particlesMesh = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      MAX_PARTICLE_INSTANCES
    );
    particlesMesh.frustumCulled = false;
    particlesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PARTICLE_INSTANCES; i++) {
      particlesMesh.setColorAt(i, _whiteColor);
    }
    scene.add(particlesMesh);
    disposables.push(particleGeo, particleMat);

    // 9. Pooled 3D Laser Bolts, Power-Ups, and Shockwaves
    const laserGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.65, 8);
    laserGeo.rotateX(Math.PI / 2);
    const blueLaserMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const redLaserMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
    disposables.push(laserGeo, blueLaserMat, redLaserMat);

    const laserPool = Array.from({ length: MAX_LASER_SLOTS }).map(() => {
      const m = new THREE.Mesh(laserGeo, blueLaserMat);
      m.visible = false;
      scene.add(m);
      return m;
    });

    const powerUpGeo = new THREE.CapsuleGeometry(0.18, 0.85, 6, 12);
    powerUpGeo.rotateZ(Math.PI / 2);
    const powerUpMats: Record<PowerUpType, THREE.MeshStandardMaterial> = {
      EXPAND: new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.7,
        roughness: 0.25,
        metalness: 0.5,
      }),
      MULTIBALL: new THREE.MeshStandardMaterial({
        color: 0x059669,
        emissive: 0x10b981,
        emissiveIntensity: 0.7,
        roughness: 0.25,
        metalness: 0.5,
      }),
      FIREBALL: new THREE.MeshStandardMaterial({
        color: 0xea580c,
        emissive: 0xf97316,
        emissiveIntensity: 0.7,
        roughness: 0.25,
        metalness: 0.5,
      }),
      SLOW: new THREE.MeshStandardMaterial({
        color: 0x7c3aed,
        emissive: 0x8b5cf6,
        emissiveIntensity: 0.7,
        roughness: 0.25,
        metalness: 0.5,
      }),
    };
    disposables.push(powerUpGeo, ...Object.values(powerUpMats));

    const powerUpPool = Array.from({ length: MAX_POWERUP_SLOTS }).map(() => {
      const m = new THREE.Mesh(powerUpGeo, powerUpMats.EXPAND);
      m.visible = false;
      scene.add(m);
      return m;
    });

    const ringGeo = new THREE.RingGeometry(0.85, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(ringGeo, ringMat);

    const ringPool = Array.from({ length: MAX_RING_SLOTS }).map(() => {
      const m = new THREE.Mesh(ringGeo, ringMat);
      m.visible = false;
      scene.add(m);
      return m;
    });

    // Pre-compile WebGL shaders before first frame to avoid first-hit stutter
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Simulation helpers
    let rafId = 0;
    let timeoutId = 0;
    let disposed = false;
    let lastTimestamp = performance.now();
    let lastRenderTimestamp = lastTimestamp;
    let accumulator = 0;
    let hudThrottle = 0;
    let flameEmitTimer = 0;
    let fpsCounterFrames = 0;
    let fpsWindowStart = lastTimestamp;

    const spawnParticles = (
      x: number,
      y: number,
      color: string,
      count = 12,
      gravity = 320
    ) => {
      const sim = simRef.current;
      for (let i = 0; i < count; i++) {
        if (sim.particles.length >= MAX_PARTICLE_INSTANCES) break;
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 210;
        const life = 0.35 + Math.random() * 0.35;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3 + Math.random() * 4,
          color,
          alpha: 1,
          life,
          maxLife: life,
          gravity,
        });
      }
    };

    const emitRedFlameParticles = (ball: Ball) => {
      const sim = simRef.current;
      if (sim.particles.length >= MAX_PARTICLE_INSTANCES - 4) return;
      const speedMag = Math.hypot(ball.vx, ball.vy);
      if (speedMag < 10) return;

      const backAngle = Math.atan2(-ball.vy, -ball.vx);
      const coneSpread = ball.fireball ? 0.42 : 0.32;
      const colors = ['#DC2626', '#EF4444', '#F87171', '#F97316', '#FBBF24'];

      const count = ball.fireball ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const angle = backAngle + (Math.random() - 0.5) * coneSpread;
        const pSpeed = 65 + Math.random() * 125;
        const life = 0.16 + Math.random() * 0.18;
        const rearX = ball.x + Math.cos(backAngle) * (ball.radius * 0.55);
        const rearY = ball.y + Math.sin(backAngle) * (ball.radius * 0.55);

        sim.particles.push({
          x: rearX + (Math.random() - 0.5) * 3,
          y: rearY + (Math.random() - 0.5) * 3,
          vx: Math.cos(angle) * pSpeed,
          vy: Math.sin(angle) * pSpeed,
          size: ball.fireball ? 4 + Math.random() * 3 : 3 + Math.random() * 2.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 1,
          life,
          maxLife: life,
          gravity: -40,
        });
      }
    };

    const maybeSpawnPowerUp = (brick: Brick) => {
      const sim = simRef.current;
      if (sim.powerUps.length >= 3) return;
      if (Math.random() > 0.22) return;

      const pool: PowerUpType[] = ['EXPAND', 'MULTIBALL', 'FIREBALL', 'SLOW'];
      const chosen = pool[Math.floor(Math.random() * pool.length)];

      sim.powerUps.push({
        id: sim.nextPowerUpId++,
        x: brick.x + brick.width / 2 - 34,
        y: brick.y + brick.height / 2,
        width: 68,
        height: 22,
        vy: 165,
        type: chosen,
      });
    };

    const applyPowerUp = (type: PowerUpType, catcher: Paddle) => {
      const sim = simRef.current;
      const level = LEVELS[levelIndex] ?? LEVELS[0];
      soundEngine.playPowerUp();

      if (type === 'EXPAND') {
        catcher.expandTimer = 11;
        catcher.targetWidth = Math.min(220, Math.round(catcher.baseWidth * 1.48));
      } else if (type === 'SLOW') {
        sim.slowTimer = 9;
        sim.balls.forEach((b) => {
          const slowed = level.ballSpeed * 0.75;
          const mag = Math.hypot(b.vx, b.vy) || 1;
          b.speed = slowed;
          if (!b.stuckToPaddle) {
            b.vx = (b.vx / mag) * slowed;
            b.vy = (b.vy / mag) * slowed;
          }
        });
      } else if (type === 'FIREBALL') {
        sim.fireballTimer = 8;
        sim.balls.forEach((b) => {
          b.fireball = true;
        });
      } else if (type === 'MULTIBALL') {
        const source =
          sim.balls.find((b) => b.owner === catcher.playerId) ?? sim.balls[0];
        if (!source) return;
        const speed = sim.slowTimer > 0 ? level.ballSpeed * 0.78 : level.ballSpeed;
        const angles = [-0.45, 0.45];
        angles.forEach((offsetAngle) => {
          if (sim.balls.length >= MAX_BALL_SLOTS) return;
          const baseAngle = source.stuckToPaddle
            ? offsetAngle
            : Math.atan2(source.vx, -source.vy) + offsetAngle;
          sim.balls.push({
            id: sim.nextBallId++,
            owner: catcher.playerId,
            x: source.x,
            y: source.y,
            vx: speed * Math.sin(baseAngle),
            vy: -Math.abs(speed * Math.cos(baseAngle)) || -speed * 0.85,
            radius: BALL_RADIUS,
            speed,
            stuckToPaddle: false,
            paddleOffset: 0,
            fireball: sim.fireballTimer > 0,
            trail: [],
          });
        });
      }
    };

    const awardPoints = (owner: PlayerId, pts: number) => {
      const sim = simRef.current;
      if (owner === 2 && playerCountRef.current === 2) {
        sim.p2Score += pts;
      } else {
        sim.p1Score += pts;
      }
    };

    const damageBrick = (brick: Brick, owner: PlayerId, isFireballPierce = false) => {
      const sim = simRef.current;
      if (!brick.alive) return;

      awardPoints(owner, POINTS_PER_BRICK_HIT);
      sim.combo += 1;

      const palette = BRICK_PALETTE[brick.color];
      const cx = brick.x + brick.width / 2;
      const cy = brick.y + brick.height / 2;

      sim.floatingScores.push({
        x: cx,
        y: cy - 4,
        text: `+${POINTS_PER_BRICK_HIT}`,
        color: owner === 2 && playerCountRef.current === 2 ? '#FCA5A5' : '#93C5FD',
        life: 0.7,
        maxLife: 0.7,
      });

      brick.hp = isFireballPierce ? 0 : brick.hp - 1;
      brick.hitFlash = 1;

      if (brick.hp <= 0) {
        brick.alive = false;
        soundEngine.playBrickBreak(sim.combo);
        spawnParticles(cx, cy, palette.highlight, 12);
        maybeSpawnPowerUp(brick);
      } else {
        soundEngine.playSteelClink();
        spawnParticles(cx, cy, '#E2E8F0', 5);
      }
    };

    const spawnGreenAlien = () => {
      const sim = simRef.current;
      const fromLeft = Math.random() > 0.5;
      const laneY = 285 + Math.random() * 65;
      sim.alien = {
        active: true,
        x: fromLeft ? WALL_SIZE - 46 : CANVAS_WIDTH - WALL_SIZE - 6,
        y: laneY,
        baseY: laneY,
        width: 52,
        height: 36,
        vx: fromLeft ? 132 : -132,
        phase: Math.random() * Math.PI * 2,
        pulse: 0,
      };
      soundEngine.playAlienSpawn();
    };

    const triggerAlienSpecialPower = (hitX: number, hitY: number, owner: PlayerId) => {
      const sim = simRef.current;
      const level = LEVELS[levelIndex] ?? LEVELS[0];

      const power = ALIEN_POWER_CYCLE[sim.alienPowerCursor % ALIEN_POWER_CYCLE.length];
      sim.alienPowerCursor += 1;

      const label = ALIEN_POWER_LABELS[power];
      sim.lastAlienPowerLabel = label;
      sim.alienBannerTimer = 3.2;

      awardPoints(owner, 50);
      sim.floatingScores.push({
        x: hitX,
        y: hitY - 12,
        text: `+50 ${label}!`,
        color: '#4ADE80',
        life: 1.35,
        maxLife: 1.35,
      });

      sim.shockwaves.push({
        x: hitX,
        y: hitY,
        radius: 10,
        maxRadius: 150,
        color: '#4ADE80',
        alpha: 1,
      });
      spawnParticles(hitX, hitY, '#4ADE80', 24, 120);
      soundEngine.playAlienHitPower();

      if (power === 'TRIPLE_FIREBALL') {
        sim.fireballTimer = 10;
        const source = sim.balls.find((b) => b.owner === owner) ?? sim.balls[0];
        if (source) {
          const speed = sim.slowTimer > 0 ? level.ballSpeed * 0.78 : level.ballSpeed;
          const angles = [-0.42, 0.42];
          angles.forEach((offsetAngle) => {
            if (sim.balls.length >= MAX_BALL_SLOTS) return;
            const baseAngle = source.stuckToPaddle
              ? offsetAngle
              : Math.atan2(source.vx, -source.vy) + offsetAngle;
            sim.balls.push({
              id: sim.nextBallId++,
              owner,
              x: source.x,
              y: source.y,
              vx: speed * Math.sin(baseAngle),
              vy: -Math.abs(speed * Math.cos(baseAngle)) || -speed * 0.85,
              radius: BALL_RADIUS,
              speed,
              stuckToPaddle: false,
              paddleOffset: 0,
              fireball: true,
              trail: [],
            });
          });
        }
        sim.balls.forEach((b) => {
          b.fireball = true;
        });
      } else if (power === 'LASER_MEGA_PADDLE') {
        const targetPaddle =
          sim.paddles.find((p) => p.playerId === owner) ?? sim.paddles[0];
        if (targetPaddle) {
          targetPaddle.expandTimer = Math.max(targetPaddle.expandTimer, 12);
          targetPaddle.laserTimer = 12;
          targetPaddle.laserCooldown = 0.05;
          targetPaddle.targetWidth = 220;
        }
      } else if (power === 'PLASMA_NOVA_LIFE') {
        if (owner === 2 && playerCountRef.current === 2) {
          sim.p2Lives = Math.min(5, sim.p2Lives + 1);
        } else {
          sim.p1Lives = Math.min(5, sim.p1Lives + 1);
        }
        sim.shockwaves.push({
          x: hitX,
          y: hitY,
          radius: 16,
          maxRadius: 280,
          color: '#22D3EE',
          alpha: 1,
        });
        const aliveBricks = sim.bricks
          .filter((b) => b.alive)
          .sort((a, b) => {
            const da = Math.hypot(a.x + a.width / 2 - hitX, a.y + a.height / 2 - hitY);
            const db = Math.hypot(b.x + b.width / 2 - hitX, b.y + b.height / 2 - hitY);
            return da - db;
          })
          .slice(0, 6);
        aliveBricks.forEach((brick) => {
          damageBrick(brick, owner, true);
        });
      } else if (power === 'SAFETY_SHIELD') {
        sim.shieldTimer = 14;
        sim.slowTimer = Math.max(sim.slowTimer, 8);
        sim.balls.forEach((b) => {
          const slowed = level.ballSpeed * 0.8;
          const mag = Math.hypot(b.vx, b.vy) || 1;
          b.speed = slowed;
          if (!b.stuckToPaddle) {
            b.vx = (b.vx / mag) * slowed;
            b.vy = (b.vy / mag) * slowed;
          }
        });
      }
    };

    const emitHud = () => {
      const sim = simRef.current;
      const level = LEVELS[levelIndex] ?? LEVELS[0];
      const remainingBricks = sim.bricks.reduce(
        (acc, b) => acc + (b.alive ? 1 : 0),
        0
      );

      const maxExpand = Math.max(0, ...sim.paddles.map((p) => p.expandTimer));
      const maxLaser = Math.max(0, ...sim.paddles.map((p) => p.laserTimer));

      callbacksRef.current.onHudUpdate({
        playerCount: playerCountRef.current,
        score: sim.p1Score + sim.p2Score,
        p1Score: sim.p1Score,
        p2Score: sim.p2Score,
        lives: sim.p1Lives + sim.p2Lives,
        p1Lives: sim.p1Lives,
        p2Lives: sim.p2Lives,
        levelIndex,
        totalLevels: LEVELS.length,
        levelName: level.name,
        remainingBricks,
        totalBricksInLevel: sim.totalBricksInLevel,
        ballAttached: sim.balls.some((b) => b.stuckToPaddle),
        fps: sim.measuredFps,
        alienActive: sim.alien.active,
        alienCountdown: sim.alien.active
          ? 0
          : Math.max(0, Math.ceil(ALIEN_SPAWN_INTERVAL - sim.alienSpawnTimer)),
        lastAlienPowerLabel: sim.alienBannerTimer > 0 ? sim.lastAlienPowerLabel : null,
        activeEffects: {
          expandRemaining: Math.ceil(maxExpand),
          fireballRemaining: Math.ceil(sim.fireballTimer),
          slowRemaining: Math.ceil(sim.slowTimer),
          laserRemaining: Math.ceil(maxLaser),
          shieldRemaining: Math.ceil(sim.shieldTimer),
        },
      });
    };

    const updateSimulation = (dt: number) => {
      const sim = simRef.current;
      const level = LEVELS[levelIndex] ?? LEVELS[0];
      const isTwoPlayer = playerCountRef.current === 2;

      sim.visualClock += dt;

      if (sim.shakeTime > 0) sim.shakeTime = Math.max(0, sim.shakeTime - dt);
      if (sim.alienBannerTimer > 0) {
        sim.alienBannerTimer = Math.max(0, sim.alienBannerTimer - dt);
      }

      if (sim.fireballTimer > 0) {
        sim.fireballTimer = Math.max(0, sim.fireballTimer - dt);
        if (sim.fireballTimer === 0) {
          sim.balls.forEach((b) => {
            b.fireball = false;
          });
        }
      }
      if (sim.slowTimer > 0) {
        sim.slowTimer = Math.max(0, sim.slowTimer - dt);
        if (sim.slowTimer === 0) {
          sim.balls.forEach((b) => {
            b.speed = level.ballSpeed;
            if (!b.stuckToPaddle) {
              const mag = Math.hypot(b.vx, b.vy) || 1;
              b.vx = (b.vx / mag) * level.ballSpeed;
              b.vy = (b.vy / mag) * level.ballSpeed;
            }
          });
        }
      }
      if (sim.shieldTimer > 0) {
        sim.shieldTimer = Math.max(0, sim.shieldTimer - dt);
      }

      for (const paddle of sim.paddles) {
        if (Math.abs(paddle.width - paddle.targetWidth) > 0.5) {
          const prevCenter = paddle.x + paddle.width / 2;
          paddle.width +=
            (paddle.targetWidth - paddle.width) * Math.min(1, dt * 12);
          paddle.x = prevCenter - paddle.width / 2;
        }

        if (paddle.expandTimer > 0) {
          paddle.expandTimer = Math.max(0, paddle.expandTimer - dt);
          if (paddle.expandTimer === 0) {
            paddle.targetWidth = paddle.baseWidth;
          }
        }
        if (paddle.laserCooldown > 0) {
          paddle.laserCooldown = Math.max(0, paddle.laserCooldown - dt);
        }
        if (paddle.laserTimer > 0) {
          paddle.laserTimer = Math.max(0, paddle.laserTimer - dt);
          if (
            paddle.laserCooldown === 0 &&
            sim.balls.some((b) => !b.stuckToPaddle)
          ) {
            sim.lasers.push(
              {
                owner: paddle.playerId,
                x: paddle.x + 12,
                y: paddle.y - 10,
                vy: -740,
                width: 4,
                height: 16,
              },
              {
                owner: paddle.playerId,
                x: paddle.x + paddle.width - 16,
                y: paddle.y - 10,
                vy: -740,
                width: 4,
                height: 16,
              }
            );
            paddle.laserCooldown = 0.42;
            soundEngine.playLaserShoot();
          }
        }

        let dirX = 0;
        let dirY = 0;
        if (paddle.playerId === 1) {
          if (sim.keys.a || (!isTwoPlayer && sim.keys.left)) dirX -= 1;
          if (sim.keys.d || (!isTwoPlayer && sim.keys.right)) dirX += 1;
          if (isTwoPlayer) {
            if (sim.keys.w) dirY -= 1;
            if (sim.keys.s) dirY += 1;
          }
        } else {
          if (sim.keys.left) dirX -= 1;
          if (sim.keys.right) dirX += 1;
          if (sim.keys.up) dirY -= 1;
          if (sim.keys.down) dirY += 1;
        }

        if (dirX !== 0) paddle.x += dirX * KEYBOARD_PADDLE_SPEED_X * dt;
        if (dirY !== 0) paddle.y += dirY * KEYBOARD_PADDLE_SPEED_Y * dt;

        paddle.x = Math.max(
          WALL_SIZE,
          Math.min(CANVAS_WIDTH - WALL_SIZE - paddle.width, paddle.x)
        );
        paddle.y = Math.max(PADDLE_MIN_Y, Math.min(PADDLE_MAX_Y, paddle.y));
      }

      if (!sim.alien.active) {
        sim.alienSpawnTimer += dt;
        if (sim.alienSpawnTimer >= ALIEN_SPAWN_INTERVAL) {
          sim.alienSpawnTimer = 0;
          spawnGreenAlien();
        }
      } else {
        sim.alien.x += sim.alien.vx * dt;
        sim.alien.phase += dt * 3.4;
        sim.alien.pulse += dt * 6;
        sim.alien.y = sim.alien.baseY + Math.sin(sim.alien.phase) * 20;

        if (
          (sim.alien.vx > 0 && sim.alien.x > CANVAS_WIDTH + 30) ||
          (sim.alien.vx < 0 && sim.alien.x + sim.alien.width < -30)
        ) {
          sim.alien.active = false;
          sim.alienSpawnTimer = 0;
        }
      }

      for (const brick of sim.bricks) {
        if (brick.hitFlash > 0) {
          brick.hitFlash = Math.max(0, brick.hitFlash - dt * 5);
        }
      }

      let hudDirty = false;
      const nextLasers: LaserBolt[] = [];
      for (const bolt of sim.lasers) {
        bolt.y += bolt.vy * dt;
        if (bolt.y + bolt.height < WALL_SIZE) continue;

        let hitBrick = false;
        for (const brick of sim.bricks) {
          if (!brick.alive) continue;
          if (
            bolt.x + bolt.width >= brick.x &&
            bolt.x <= brick.x + brick.width &&
            bolt.y <= brick.y + brick.height &&
            bolt.y + bolt.height >= brick.y
          ) {
            damageBrick(brick, bolt.owner, false);
            hudDirty = true;
            hitBrick = true;
            break;
          }
        }
        if (!hitBrick && nextLasers.length < MAX_LASER_SLOTS) {
          nextLasers.push(bolt);
        }
      }
      sim.lasers = nextLasers;

      flameEmitTimer += dt;
      const shouldEmitFlame = flameEmitTimer >= 1 / 60;
      if (shouldEmitFlame) {
        flameEmitTimer = 0;
      }

      const survivedBalls: Ball[] = [];
      const lostOwners = new Set<PlayerId>();

      for (const ball of sim.balls) {
        if (ball.stuckToPaddle) {
          const ownerPaddle =
            sim.paddles.find((p) => p.playerId === ball.owner) ?? sim.paddles[0];
          ball.x = ownerPaddle.x + ownerPaddle.width / 2 + ball.paddleOffset;
          ball.y = ownerPaddle.y - ball.radius - 1;
          ball.trail = [];
          survivedBalls.push(ball);
          continue;
        }

        if (shouldEmitFlame) {
          emitRedFlameParticles(ball);
        }

        const totalDist = Math.hypot(ball.vx, ball.vy) * dt;
        const steps = Math.max(1, Math.ceil(totalDist / 4));
        const subDt = dt / steps;

        let ballAlive = true;

        for (let step = 0; step < steps; step++) {
          ball.x += ball.vx * subDt;
          ball.y += ball.vy * subDt;

          if (ball.x - ball.radius <= WALL_SIZE) {
            ball.x = WALL_SIZE + ball.radius;
            ball.vx = Math.abs(ball.vx);
            soundEngine.playWallHit();
          } else if (ball.x + ball.radius >= CANVAS_WIDTH - WALL_SIZE) {
            ball.x = CANVAS_WIDTH - WALL_SIZE - ball.radius;
            ball.vx = -Math.abs(ball.vx);
            soundEngine.playWallHit();
          }

          if (ball.y - ball.radius <= WALL_SIZE) {
            ball.y = WALL_SIZE + ball.radius;
            ball.vy = Math.abs(ball.vy);
            soundEngine.playWallHit();
          }

          if (
            sim.shieldTimer > 0 &&
            ball.vy > 0 &&
            ball.y + ball.radius >= CANVAS_HEIGHT - 12
          ) {
            ball.y = CANVAS_HEIGHT - 12 - ball.radius - 1;
            ball.vy = -Math.abs(ball.vy);
            spawnParticles(ball.x, CANVAS_HEIGHT - 12, '#22D3EE', 8, -80);
            soundEngine.playShieldBounce();
          } else if (ball.y - ball.radius > CANVAS_HEIGHT + 10) {
            ballAlive = false;
            lostOwners.add(ball.owner);
            break;
          }

          for (const paddle of sim.paddles) {
            if (
              ball.vy > 0 &&
              ball.y + ball.radius >= paddle.y &&
              ball.y - ball.radius <= paddle.y + paddle.height &&
              ball.x + ball.radius >= paddle.x &&
              ball.x - ball.radius <= paddle.x + paddle.width
            ) {
              const paddleCenter = paddle.x + paddle.width / 2;
              const hitNorm = Math.max(
                -1,
                Math.min(1, (ball.x - paddleCenter) / (paddle.width / 2))
              );
              const maxAngle = (64 * Math.PI) / 180;
              const bounceAngle = hitNorm * maxAngle;
              const currentSpeed = Math.hypot(ball.vx, ball.vy) || ball.speed;

              ball.vx = currentSpeed * Math.sin(bounceAngle);
              ball.vy = -Math.abs(currentSpeed * Math.cos(bounceAngle));
              ball.y = paddle.y - ball.radius - 0.5;
              ball.owner = paddle.playerId;
              sim.combo = 0;
              soundEngine.playPaddleHit();
              break;
            }
          }

          if (sim.alien.active) {
            const alien = sim.alien;
            const closestX = Math.max(alien.x, Math.min(ball.x, alien.x + alien.width));
            const closestY = Math.max(alien.y, Math.min(ball.y, alien.y + alien.height));
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;

            if (dx * dx + dy * dy <= ball.radius * ball.radius) {
              const hitX = alien.x + alien.width / 2;
              const hitY = alien.y + alien.height / 2;
              alien.active = false;
              sim.alienSpawnTimer = 0;

              ball.vy = -ball.vy;
              triggerAlienSpecialPower(hitX, hitY, ball.owner);
              hudDirty = true;
            }
          }

          for (const brick of sim.bricks) {
            if (!brick.alive) continue;

            const closestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
            const closestY = Math.max(brick.y, Math.min(ball.y, brick.y + brick.height));
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;

            if (dx * dx + dy * dy <= ball.radius * ball.radius) {
              damageBrick(brick, ball.owner, ball.fireball);
              hudDirty = true;

              const shouldBounce = !ball.fireball || brick.maxHp > 1;
              if (shouldBounce) {
                const overlapLeft = ball.x + ball.radius - brick.x;
                const overlapRight = brick.x + brick.width - (ball.x - ball.radius);
                const overlapTop = ball.y + ball.radius - brick.y;
                const overlapBottom = brick.y + brick.height - (ball.y - ball.radius);
                const minOverlapX = Math.min(overlapLeft, overlapRight);
                const minOverlapY = Math.min(overlapTop, overlapBottom);

                if (minOverlapX < minOverlapY) {
                  ball.vx = -ball.vx;
                } else {
                  ball.vy = -ball.vy;
                }
              }
              break;
            }
          }
        }

        if (ballAlive) {
          survivedBalls.push(ball);
        }
      }

      sim.balls = survivedBalls;

      if (lostOwners.size > 0) {
        for (const owner of lostOwners) {
          const stillHasBall = sim.balls.some((b) => b.owner === owner);
          if (stillHasBall) continue;

          if (owner === 1) {
            sim.p1Lives = Math.max(0, sim.p1Lives - 1);
            if (sim.p1Lives > 0) {
              const p1 = sim.paddles.find((p) => p.playerId === 1) ?? sim.paddles[0];
              p1.expandTimer = 0;
              p1.laserTimer = 0;
              p1.targetWidth = p1.baseWidth;
              p1.width = p1.baseWidth;
              sim.balls.push({
                id: sim.nextBallId++,
                owner: 1,
                x: p1.x + p1.width / 2,
                y: p1.y - BALL_RADIUS - 1,
                vx: 0,
                vy: 0,
                radius: BALL_RADIUS,
                speed: level.ballSpeed,
                stuckToPaddle: true,
                paddleOffset: 0,
                fireball: sim.fireballTimer > 0,
                trail: [],
              });
              soundEngine.playLifeLost();
              sim.shakeTime = 0.2;
            }
          } else if (owner === 2 && isTwoPlayer) {
            sim.p2Lives = Math.max(0, sim.p2Lives - 1);
            if (sim.p2Lives > 0) {
              const p2 = sim.paddles.find((p) => p.playerId === 2);
              if (p2) {
                p2.expandTimer = 0;
                p2.laserTimer = 0;
                p2.targetWidth = p2.baseWidth;
                p2.width = p2.baseWidth;
                sim.balls.push({
                  id: sim.nextBallId++,
                  owner: 2,
                  x: p2.x + p2.width / 2,
                  y: p2.y - BALL_RADIUS - 1,
                  vx: 0,
                  vy: 0,
                  radius: BALL_RADIUS,
                  speed: level.ballSpeed,
                  stuckToPaddle: true,
                  paddleOffset: 0,
                  fireball: sim.fireballTimer > 0,
                  trail: [],
                });
              }
              soundEngine.playLifeLost();
              sim.shakeTime = 0.2;
            }
          }
        }

        if (sim.balls.length === 0) {
          if (sim.p1Lives > 0) {
            const p1 = sim.paddles.find((p) => p.playerId === 1) ?? sim.paddles[0];
            sim.balls.push({
              id: sim.nextBallId++,
              owner: 1,
              x: p1.x + p1.width / 2,
              y: p1.y - BALL_RADIUS - 1,
              vx: 0,
              vy: 0,
              radius: BALL_RADIUS,
              speed: level.ballSpeed,
              stuckToPaddle: true,
              paddleOffset: 0,
              fireball: sim.fireballTimer > 0,
              trail: [],
            });
          } else if (isTwoPlayer && sim.p2Lives > 0) {
            const p2 = sim.paddles.find((p) => p.playerId === 2);
            if (p2) {
              sim.balls.push({
                id: sim.nextBallId++,
                owner: 2,
                x: p2.x + p2.width / 2,
                y: p2.y - BALL_RADIUS - 1,
                vx: 0,
                vy: 0,
                radius: BALL_RADIUS,
                speed: level.ballSpeed,
                stuckToPaddle: true,
                paddleOffset: 0,
                fireball: sim.fireballTimer > 0,
                trail: [],
              });
            }
          }
        }
        hudDirty = true;
      }

      const nextPowerUps: PowerUp[] = [];
      for (const pu of sim.powerUps) {
        pu.y += pu.vy * dt;

        let caughtBy: Paddle | null = null;
        for (const paddle of sim.paddles) {
          const hit =
            pu.x + pu.width >= paddle.x &&
            pu.x <= paddle.x + paddle.width &&
            pu.y + pu.height >= paddle.y &&
            pu.y <= paddle.y + paddle.height;
          if (hit) {
            caughtBy = paddle;
            break;
          }
        }

        if (caughtBy) {
          applyPowerUp(pu.type, caughtBy);
          hudDirty = true;
          continue;
        }

        if (pu.y <= CANVAS_HEIGHT + 30) {
          nextPowerUps.push(pu);
        }
      }
      sim.powerUps = nextPowerUps;

      const nextRings: ShockwaveRing[] = [];
      for (const ring of sim.shockwaves) {
        ring.radius += 340 * dt;
        ring.alpha = Math.max(0, 1 - ring.radius / ring.maxRadius);
        if (ring.radius < ring.maxRadius) {
          nextRings.push(ring);
        }
      }
      sim.shockwaves = nextRings;

      const nextParticles: Particle[] = [];
      for (const p of sim.particles) {
        p.life -= dt;
        if (p.life <= 0) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += (p.gravity ?? 320) * dt;
        p.alpha = Math.max(0, p.life / p.maxLife);
        nextParticles.push(p);
      }
      sim.particles = nextParticles;

      const nextPopups: FloatingScore[] = [];
      for (const fs of sim.floatingScores) {
        fs.life -= dt;
        if (fs.life <= 0) continue;
        fs.y -= 38 * dt;
        nextPopups.push(fs);
      }
      sim.floatingScores = nextPopups;

      const remainingBricks = sim.bricks.reduce(
        (acc, b) => acc + (b.alive ? 1 : 0),
        0
      );

      if (remainingBricks === 0 && !sim.levelCompleted) {
        sim.levelCompleted = true;
        emitHud();
        soundEngine.playLevelWon();
        callbacksRef.current.onLevelWon(
          sim.p1Score + sim.p2Score,
          sim.p1Score,
          sim.p2Score,
          sim.p1Lives + sim.p2Lives
        );
        return;
      }

      const totalLivesLeft = sim.p1Lives + (isTwoPlayer ? sim.p2Lives : 0);
      if (totalLivesLeft <= 0 && !sim.gameOverTriggered) {
        sim.gameOverTriggered = true;
        sim.combo = 0;
        sim.shakeTime = 0.25;
        emitHud();
        soundEngine.playGameOver();
        callbacksRef.current.onGameOver(
          sim.p1Score + sim.p2Score,
          sim.p1Score,
          sim.p2Score
        );
        return;
      }

      hudThrottle += dt;
      if (hudDirty || hudThrottle >= 0.2) {
        hudThrottle = 0;
        emitHud();
      }
    };

    const sync3DSceneAndRender = (frameDt: number) => {
      const sim = simRef.current;
      const isTwoPlayer = playerCountRef.current === 2;

      // Subtle smooth 3D camera sway + impact shake
      let camTargetX = 0;
      if (sim.balls.length > 0) {
        camTargetX = toWorldX(sim.balls[0].x) * 0.045;
      }
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camTargetX, 4, frameDt);
      if (sim.shakeTime > 0) {
        camera.position.y = 17.5 + (Math.random() - 0.5) * sim.shakeTime * 1.4;
      } else {
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 17.5, 10, frameDt);
      }
      camera.lookAt(camera.position.x * 0.2, 0, 0.5);

      // 1. Update Instanced Bricks
      bricksMesh.count = Math.min(sim.bricks.length, MAX_BRICK_INSTANCES);
      for (let i = 0; i < bricksMesh.count; i++) {
        const b = sim.bricks[i];
        if (!b.alive) {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          bricksMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }

        const bw = b.width * WORLD_SCALE;
        const bd = b.height * WORLD_SCALE;
        _dummy.position.set(
          toWorldX(b.x + b.width / 2),
          0.25,
          toWorldZ(b.y + b.height / 2)
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(bw, 0.44, bd);
        _dummy.updateMatrix();
        bricksMesh.setMatrixAt(i, _dummy.matrix);

        const pal = BRICK_PALETTE[b.color];
        _color.set(pal.base);
        if (b.maxHp > 1 && b.hp < b.maxHp) {
          _color.multiplyScalar(0.55);
        }
        if (b.hitFlash > 0) {
          _color.lerp(_whiteColor, b.hitFlash * 0.8);
        }
        bricksMesh.setColorAt(i, _color);
      }
      bricksMesh.instanceMatrix.needsUpdate = true;
      if (bricksMesh.instanceColor) bricksMesh.instanceColor.needsUpdate = true;

      // 2. Update 3D Blue & Red Paddles
      const syncPaddleRig = (
        rig: typeof p1Rig,
        paddle: Paddle | undefined,
        visible: boolean
      ) => {
        rig.group.visible = visible && !!paddle;
        if (!visible || !paddle) return;

        const pw = paddle.width * WORLD_SCALE;
        const centerX = toWorldX(paddle.x + paddle.width / 2);
        const centerZ = toWorldZ(paddle.y + paddle.height / 2);
        rig.group.position.set(centerX, 0, centerZ);

        const bodyLen = Math.max(0.4, pw - 0.44);
        rig.hull.scale.x = bodyLen;
        rig.rail.scale.x = bodyLen;
        rig.underGlow.scale.x = pw;
        rig.leftCap.position.x = -bodyLen / 2;
        rig.rightCap.position.x = bodyLen / 2;

        const laserOn = paddle.laserTimer > 0;
        rig.leftTurret.visible = laserOn;
        rig.rightTurret.visible = laserOn;
        rig.leftTurret.position.x = -bodyLen / 2 + 0.12;
        rig.rightTurret.position.x = bodyLen / 2 - 0.12;
      };

      syncPaddleRig(p1Rig, sim.paddles[0], true);
      syncPaddleRig(p2Rig, sim.paddles[1], isTwoPlayer);

      // 3. Update 3D Green Alien UFO
      alienGroup.visible = sim.alien.active;
      if (sim.alien.active) {
        const ax = toWorldX(sim.alien.x + sim.alien.width / 2);
        const az = toWorldZ(sim.alien.y + sim.alien.height / 2);
        alienGroup.position.set(ax, 0.72 + Math.sin(sim.alien.pulse) * 0.1, az);
        alienGroup.rotation.y += frameDt * 2.4;
        alienGroup.rotation.z =
          (sim.alien.vx > 0 ? -0.14 : 0.14) + Math.cos(sim.alien.phase) * 0.08;
      }

      // 4. Update Safety Shield
      shieldMesh.visible = sim.shieldTimer > 0;
      if (sim.shieldTimer > 0) {
        shieldMat.opacity = 0.65 + Math.sin(sim.visualClock * 10) * 0.25;
      }

      // 5. Update Pooled 3D Balls + Aesthetic Angled Red Flame Cones
      for (let i = 0; i < MAX_BALL_SLOTS; i++) {
        const slot = ballPool[i];
        const ball = sim.balls[i];
        if (!ball) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        slot.root.position.set(toWorldX(ball.x), 0.24, toWorldZ(ball.y));

        if (ball.fireball) {
          slot.sphere.material = fireBallMat;
        } else if (ball.owner === 2 && isTwoPlayer) {
          slot.sphere.material = redBallMat;
        } else {
          slot.sphere.material = blueBallMat;
        }

        if (ball.stuckToPaddle) {
          slot.flameGroup.visible = false;
        } else {
          slot.flameGroup.visible = true;
          const backAngle = Math.atan2(-ball.vx, -ball.vy);
          slot.flameGroup.rotation.y = Math.atan2(-ball.vx, -ball.vy);
          const flicker = 0.92 + Math.sin(sim.visualClock * 32 + ball.id) * 0.14;
          const lenScale = (ball.fireball ? 1.45 : 1.0) * flicker;
          const widthScale = ball.fireball ? 1.25 : 1.0;
          slot.flameGroup.scale.set(widthScale, widthScale, lenScale);
          void backAngle;
        }
      }

      // 6. Update Pooled Instanced Flame & Debris Particles
      particlesMesh.count = Math.min(sim.particles.length, MAX_PARTICLE_INSTANCES);
      for (let i = 0; i < particlesMesh.count; i++) {
        const pt = sim.particles[i];
        const s = (pt.size / 4) * pt.alpha;
        _dummy.position.set(toWorldX(pt.x), 0.22 + (1 - pt.alpha) * 0.45, toWorldZ(pt.y));
        _dummy.rotation.set(pt.life * 6, pt.life * 4, 0);
        _dummy.scale.setScalar(Math.max(0.01, s));
        _dummy.updateMatrix();
        particlesMesh.setMatrixAt(i, _dummy.matrix);
        _color.set(pt.color);
        particlesMesh.setColorAt(i, _color);
      }
      particlesMesh.instanceMatrix.needsUpdate = true;
      if (particlesMesh.instanceColor) particlesMesh.instanceColor.needsUpdate = true;

      // 7. Update Lasers, Power-ups, and Shockwave Rings
      for (let i = 0; i < MAX_LASER_SLOTS; i++) {
        const m = laserPool[i];
        const bolt = sim.lasers[i];
        if (!bolt) {
          m.visible = false;
          continue;
        }
        m.visible = true;
        m.material = bolt.owner === 2 && isTwoPlayer ? redLaserMat : blueLaserMat;
        m.position.set(toWorldX(bolt.x), 0.26, toWorldZ(bolt.y));
      }

      for (let i = 0; i < MAX_POWERUP_SLOTS; i++) {
        const m = powerUpPool[i];
        const pu = sim.powerUps[i];
        if (!pu) {
          m.visible = false;
          continue;
        }
        m.visible = true;
        m.material = powerUpMats[pu.type];
        m.position.set(toWorldX(pu.x + pu.width / 2), 0.34, toWorldZ(pu.y + pu.height / 2));
        m.rotation.x = sim.visualClock * 3.5;
      }

      for (let i = 0; i < MAX_RING_SLOTS; i++) {
        const m = ringPool[i];
        const ring = sim.shockwaves[i];
        if (!ring) {
          m.visible = false;
          continue;
        }
        m.visible = true;
        m.position.set(toWorldX(ring.x), 0.08, toWorldZ(ring.y));
        m.scale.setScalar(Math.max(0.1, ring.radius * WORLD_SCALE));
      }

      renderer.render(scene, camera);

      // 8. Crisp 2D HUD Overlay projection for +10 popups, capsule labels & alien banner
      if (overlayCanvas && overlayCtx) {
        const dpr = window.devicePixelRatio || 1;
        const cw = overlayCanvas.clientWidth || 960;
        const ch = overlayCanvas.clientHeight || 600;
        const targetW = Math.round(cw * dpr);
        const targetH = Math.round(ch * dpr);
        if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
          overlayCanvas.width = targetW;
          overlayCanvas.height = targetH;
        }
        overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        overlayCtx.clearRect(0, 0, cw, ch);

        const projectToOverlay = (wx: number, wy: number, wz: number) => {
          _projVec.set(wx, wy, wz).project(camera);
          return {
            x: (_projVec.x * 0.5 + 0.5) * cw,
            y: (-_projVec.y * 0.5 + 0.5) * ch,
          };
        };

        // Power-up capsule text tags
        for (const pu of sim.powerUps) {
          const meta = POWERUP_META[pu.type];
          const pos = projectToOverlay(
            toWorldX(pu.x + pu.width / 2),
            0.65,
            toWorldZ(pu.y + pu.height / 2)
          );
          overlayCtx.font = '700 10px "JetBrains Mono", monospace';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillStyle = '#090E1A';
          overlayCtx.fillText(meta.label, pos.x + 1, pos.y + 1);
          overlayCtx.fillStyle = meta.cssText;
          overlayCtx.fillText(meta.label, pos.x, pos.y);
        }

        // Floating +10 / +50 popups
        for (const fs of sim.floatingScores) {
          const alpha = Math.min(1, fs.life / (fs.maxLife * 0.5));
          const pos = projectToOverlay(
            toWorldX(fs.x),
            0.55 + (fs.maxLife - fs.life) * 1.4,
            toWorldZ(fs.y)
          );
          overlayCtx.globalAlpha = alpha;
          overlayCtx.font = '700 13px "JetBrains Mono", monospace';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillStyle = '#090E1A';
          overlayCtx.fillText(fs.text, pos.x + 1, pos.y + 1);
          overlayCtx.fillStyle = fs.color;
          overlayCtx.fillText(fs.text, pos.x, pos.y);
        }
        overlayCtx.globalAlpha = 1;

        // Launch guide prompt
        if (
          statusRef.current === 'PLAYING' &&
          sim.balls.some((b) => b.stuckToPaddle)
        ) {
          overlayCtx.fillStyle = 'rgba(226, 232, 240, 0.85)';
          overlayCtx.font = '600 13px "Plus Jakarta Sans", sans-serif';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillText(
            isTwoPlayer
              ? 'Mavi Top: W · Kırmızı Top: ↑ (veya Boşluk ile fırlat)'
              : 'Topu fırlatmak için tıkla veya Boşluk tuşuna bas',
            cw / 2,
            ch - 22
          );
        }

        // Alien special power announcement
        if (sim.alienBannerTimer > 0 && sim.lastAlienPowerLabel) {
          overlayCtx.globalAlpha = Math.min(1, sim.alienBannerTimer * 1.4);
          overlayCtx.font = '700 15px "Outfit", sans-serif';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillStyle = '#4ADE80';
          overlayCtx.fillText(
            `YEŞİL UZAYLI GÜCÜ: ${sim.lastAlienPowerLabel}`,
            cw / 2,
            34
          );
          overlayCtx.globalAlpha = 1;
        }
      }
    };

    // Software WebGL GPU-fence pacing per Three.js skill
    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    }

    const tick = (now: number) => {
      if (disposed) return;

      const limit = fpsLimitRef.current;
      if (!isSoftwareGl && limit !== 'auto') {
        const minFrameMs = 1000 / limit - 0.8;
        if (now - lastRenderTimestamp < minFrameMs) {
          rafId = requestAnimationFrame(tick);
          return;
        }
      }
      lastRenderTimestamp = now;

      fpsCounterFrames += 1;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 500) {
        simRef.current.measuredFps = Math.round((fpsCounterFrames * 1000) / fpsElapsed);
        fpsCounterFrames = 0;
        fpsWindowStart = now;
        if (statusRef.current !== 'PLAYING') {
          emitHud();
        }
      }

      const rawDt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      if (statusRef.current === 'PLAYING') {
        accumulator += rawDt;
        while (accumulator >= FIXED_DT) {
          updateSimulation(FIXED_DT);
          accumulator -= FIXED_DT;
        }
      } else {
        accumulator = 0;
      }

      sync3DSceneAndRender(rawDt);

      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(() => tick(performance.now()));
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [playerCount, levelIndex, runNonce]);

  const movePaddleToClientX = (clientX: number) => {
    if (playerCountRef.current !== 1) return;
    const mount = mountRef.current;
    if (!mount || statusRef.current !== 'PLAYING') return;

    const rect = mount.getBoundingClientRect();
    if (rect.width <= 0) return;

    const logicalX = ((clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const sim = simRef.current;
    const paddle = sim.paddles[0];
    if (!paddle) return;

    const minX = WALL_SIZE;
    const maxX = CANVAS_WIDTH - WALL_SIZE - paddle.width;
    paddle.x = Math.max(minX, Math.min(maxX, logicalX - paddle.width / 2));
  };

  const handleStageClick = () => {
    if (statusRef.current !== 'PLAYING') return;
    const sim = simRef.current;
    const level = LEVELS[levelIndex] ?? LEVELS[0];
    let launched = false;

    sim.balls.forEach((ball) => {
      if (ball.stuckToPaddle) {
        ball.stuckToPaddle = false;
        const speed = sim.slowTimer > 0 ? level.ballSpeed * 0.78 : level.ballSpeed;
        ball.speed = speed;
        const dirBias = ball.owner === 1 ? 1 : -1;
        const angle = dirBias * (0.28 + Math.random() * 0.16);
        ball.vx = speed * Math.sin(angle);
        ball.vy = -speed * Math.cos(angle);
        launched = true;
      }
    });

    if (launched) {
      soundEngine.playPaddleHit();
    } else if (playerCountRef.current === 1) {
      const p1 = sim.paddles[0];
      if (p1 && p1.laserTimer > 0 && p1.laserCooldown <= 0) {
        sim.lasers.push(
          {
            owner: 1,
            x: p1.x + 12,
            y: p1.y - 10,
            vy: -740,
            width: 4,
            height: 16,
          },
          {
            owner: 1,
            x: p1.x + p1.width - 16,
            y: p1.y - 10,
            vy: -740,
            width: 4,
            height: 16,
          }
        );
        p1.laserCooldown = 0.22;
        soundEngine.playLaserShoot();
      }
    }
  };

  return (
    <div
      className="relative w-full h-full rounded-xl overflow-hidden cursor-pointer select-none touch-none"
      onMouseMove={(e) => movePaddleToClientX(e.clientX)}
      onTouchMove={(e) => {
        if (e.touches[0]) movePaddleToClientX(e.touches[0].clientX);
      }}
      onTouchStart={(e) => {
        if (e.touches[0]) movePaddleToClientX(e.touches[0].clientX);
      }}
      onClick={handleStageClick}
      aria-label="DX-Ball 3D Oyun Alanı"
    >
      <div ref={mountRef} className="w-full h-full" />
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full"
      />
    </div>
  );
};
