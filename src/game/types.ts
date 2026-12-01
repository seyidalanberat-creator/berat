export type GameStatus =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_WON'
  | 'GAME_WON'
  | 'GAME_OVER';

export type FpsLimitOption = 'auto' | 60 | 120;
export type PlayerCount = 1 | 2;
export type PlayerId = 1 | 2;

export type BrickColorKey =
  | 'ruby'
  | 'amber'
  | 'emerald'
  | 'sapphire'
  | 'violet'
  | 'steel';

export interface Brick {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  color: BrickColorKey;
  alive: boolean;
  hitFlash: number;
}

export interface Ball {
  id: number;
  owner: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  stuckToPaddle: boolean;
  paddleOffset: number;
  fireball: boolean;
  trail: Array<{ x: number; y: number; vx: number; vy: number }>;
}

export interface Paddle {
  playerId: PlayerId;
  x: number;
  y: number;
  baseY: number;
  width: number;
  baseWidth: number;
  height: number;
  targetWidth: number;
  expandTimer: number;
  laserTimer: number;
  laserCooldown: number;
}

export type PowerUpType = 'EXPAND' | 'MULTIBALL' | 'FIREBALL' | 'SLOW';

export type AlienPowerType =
  | 'TRIPLE_FIREBALL'
  | 'LASER_MEGA_PADDLE'
  | 'PLASMA_NOVA_LIFE'
  | 'SAFETY_SHIELD';

export interface PowerUp {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  vy: number;
  type: PowerUpType;
}

export interface GreenAlien {
  active: boolean;
  x: number;
  y: number;
  baseY: number;
  width: number;
  height: number;
  vx: number;
  phase: number;
  pulse: number;
}

export interface LaserBolt {
  owner: PlayerId;
  x: number;
  y: number;
  vy: number;
  width: number;
  height: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity?: number;
}

export interface FloatingScore {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface LevelBlueprint {
  id: number;
  name: string;
  subtitle: string;
  ballSpeed: number;
  paddleWidth: number;
  layout: string[];
}

export interface ActivePowerUpTimers {
  expandRemaining: number;
  fireballRemaining: number;
  slowRemaining: number;
  laserRemaining: number;
  shieldRemaining: number;
}

export interface HudSnapshot {
  playerCount: PlayerCount;
  score: number;
  p1Score: number;
  p2Score: number;
  lives: number;
  p1Lives: number;
  p2Lives: number;
  levelIndex: number;
  totalLevels: number;
  levelName: string;
  remainingBricks: number;
  totalBricksInLevel: number;
  ballAttached: boolean;
  fps: number;
  alienActive: boolean;
  alienCountdown: number;
  lastAlienPowerLabel: string | null;
  activeEffects: ActivePowerUpTimers;
}
