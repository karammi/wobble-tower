export type DifficultyId = 'easy' | 'normal' | 'hard' | 'extreme';

export type BlockMaterial = 'wood' | 'ice' | 'anvil' | 'rubber';

export type BlockShape =
  | 'beam'
  | 'slab'
  | 'cube'
  | 'pillar'
  | 'l_shape'
  | 't_shape'
  | 'wedge';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type GameOverReason = 'TIME_UP' | 'COLLAPSED' | 'HEIGHT_LOST';

export interface DifficultyConfig {
  id: DifficultyId;
  levelNumber: number;
  name: string;
  tagline: string;
  pedestalWidth: number;
  gravityY: number;
  scoreMultiplier: number;
  windStrength: number;
  tremorIntervalSec: number;
  specialChance: number;
  complexShapeChance: number;
  dropCooldownMs: number;
  jellyCooldownSec: number;
  accentHex: string;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    levelNumber: 1,
    name: 'Level 1 · Breeze',
    tagline: 'Wide base, calm air, forgiving physics',
    pedestalWidth: 250,
    gravityY: 0.92,
    scoreMultiplier: 1.0,
    windStrength: 0,
    tremorIntervalSec: 0,
    specialChance: 0.25,
    complexShapeChance: 0.18,
    dropCooldownMs: 360,
    jellyCooldownSec: 6,
    accentHex: '#10B981',
  },
  normal: {
    id: 'normal',
    levelNumber: 2,
    name: 'Level 2 · Tremor',
    tagline: 'Balanced platform, light gusts at higher tiers',
    pedestalWidth: 204,
    gravityY: 1.05,
    scoreMultiplier: 1.25,
    windStrength: 0.00018,
    tremorIntervalSec: 18,
    specialChance: 0.42,
    complexShapeChance: 0.34,
    dropCooldownMs: 320,
    jellyCooldownSec: 7.5,
    accentHex: '#2563EB',
  },
  hard: {
    id: 'hard',
    levelNumber: 3,
    name: 'Level 3 · Earthquake',
    tagline: 'Narrow base, slippery ice & anvil spikes, seismic jolts',
    pedestalWidth: 168,
    gravityY: 1.18,
    scoreMultiplier: 1.6,
    windStrength: 0.00034,
    tremorIntervalSec: 12,
    specialChance: 0.58,
    complexShapeChance: 0.5,
    dropCooldownMs: 280,
    jellyCooldownSec: 8.5,
    accentHex: '#F59E0B',
  },
  extreme: {
    id: 'extreme',
    levelNumber: 4,
    name: 'Level 4 · Chaos',
    tagline: 'Tiny perch, heavy gravity, wild physics & max points',
    pedestalWidth: 142,
    gravityY: 1.32,
    scoreMultiplier: 2.0,
    windStrength: 0.00052,
    tremorIntervalSec: 8.5,
    specialChance: 0.72,
    complexShapeChance: 0.64,
    dropCooldownMs: 250,
    jellyCooldownSec: 9.5,
    accentHex: '#EF4444',
  },
};

export interface BlockBlueprint {
  material: BlockMaterial;
  shape: BlockShape;
  width: number;
  height: number;
  rotationSteps: number; // 0..3 (multiples of 90 deg)
  label: string;
}

export interface HudSnapshot {
  timeRemaining: number;
  score: number;
  heightMeters: number;
  peakHeightMeters: number;
  minSurvivalHeightMeters: number;
  blocksPlaced: number;
  fallenBlocks: number;
  combo: number;
  maxCombo: number;
  towerLevel: number;
  instability: number; // 0 to 1
  isSlowMo: boolean;
  windForce: number; // negative = left, positive = right
  jellyCooldownRemaining: number;
  jellyMaxCooldown: number;
  jellyActive: boolean;
  nextBlock: BlockBlueprint;
  currentBlock: BlockBlueprint;
  lastEventText: string | null;
}

export interface RunSummary {
  score: number;
  heightMeters: number;
  peakHeightMeters: number;
  blocksPlaced: number;
  maxCombo: number;
  perfectCount: number;
  towerLevel: number;
  difficulty: DifficultyId;
  reason: GameOverReason;
  stabilityBonus: number;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  heightMeters: number;
  blocksPlaced: number;
  maxCombo: number;
  difficulty: DifficultyId;
  appLevel: number;
  outcome: GameOverReason;
  createdAt: string;
}
