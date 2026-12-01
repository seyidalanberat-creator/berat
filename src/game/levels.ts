import type { Brick, BrickColorKey, LevelBlueprint } from './types';

export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 600;
export const INITIAL_LIVES_PER_LEVEL = 3;
export const POINTS_PER_BRICK_HIT = 10;

export const BRICK_PALETTE: Record<
  BrickColorKey,
  {
    base: string;
    highlight: string;
    shadow: string;
    glow: string;
    border: string;
  }
> = {
  ruby: {
    base: '#E11D48',
    highlight: '#FB7185',
    shadow: '#881337',
    glow: 'rgba(244, 63, 94, 0.45)',
    border: '#FDA4AF',
  },
  amber: {
    base: '#D97706',
    highlight: '#FBBF24',
    shadow: '#78350F',
    glow: 'rgba(245, 158, 11, 0.45)',
    border: '#FDE68A',
  },
  emerald: {
    base: '#059669',
    highlight: '#34D399',
    shadow: '#064E3B',
    glow: 'rgba(16, 185, 129, 0.45)',
    border: '#6EE7B7',
  },
  sapphire: {
    base: '#0284C7',
    highlight: '#38BDF8',
    shadow: '#0C4A6E',
    glow: 'rgba(14, 165, 233, 0.45)',
    border: '#7DD3FC',
  },
  violet: {
    base: '#7C3AED',
    highlight: '#A78BFA',
    shadow: '#4C1D95',
    glow: 'rgba(139, 92, 246, 0.45)',
    border: '#C4B5FD',
  },
  steel: {
    base: '#64748B',
    highlight: '#CBD5E1',
    shadow: '#334155',
    glow: 'rgba(148, 163, 184, 0.35)',
    border: '#E2E8F0',
  },
};

export const LEVELS: LevelBlueprint[] = [
  {
    id: 1,
    name: 'Başlangıç Duvarı',
    subtitle: '32 Tuğla · Dengeli klasik dizilim',
    ballSpeed: 420,
    paddleWidth: 132,
    layout: [
      'RRRRRRRR',
      'AAAAAAAA',
      'EEEEEEEE',
      'BBBBBBBB',
    ],
  },
  {
    id: 2,
    name: 'Elmas Matris',
    subtitle: '42 Tuğla · Elmas formasyon ve çelik çekirdek',
    ballSpeed: 445,
    paddleWidth: 128,
    layout: [
      '...BBBB...',
      '..EEEEEE..',
      '.AAAAAAAA.',
      'RRRRSSRRRR',
      '.AAAAAAAA.',
      '..EEEEEE..',
    ],
  },
  {
    id: 3,
    name: 'İkiz Kuleler',
    subtitle: '52 Tuğla · İki kale arasında seken atış koridoru',
    ballSpeed: 470,
    paddleWidth: 124,
    layout: [
      'SSSS..SSSS',
      'RRRR..RRRR',
      'AAAA..AAAA',
      'EEEE..EEEE',
      'BBBB..BBBB',
      'VVVV..VVVV',
      'SS......SS',
    ],
  },
  {
    id: 4,
    name: 'Zırhlı Kemer',
    subtitle: '62 Tuğla · Çelik kemer ve katmanlı merkez',
    ballSpeed: 495,
    paddleWidth: 120,
    layout: [
      'SSSSSSSSSS',
      'S.RRRRRR.S',
      'S.AAAAAA.S',
      'S.EEEEEE.S',
      'S.BBBBBB.S',
      'S.VVVVVV.S',
      '..SSSSSS..',
      '..BBBBBB..',
    ],
  },
  {
    id: 5,
    name: 'Kozmik Kale',
    subtitle: '74 Tuğla · Tam kapasite final meydan okuması',
    ballSpeed: 525,
    paddleWidth: 116,
    layout: [
      'SRRRRRRRRS',
      'SAAAAAAAAS',
      'SEEEEEEEES',
      'SBBBBBBBBS',
      'SVVVVVVVVS',
      'SS.RRRR.SS',
      'AA.EEEE.AA',
      'BB.VVVV.BB',
    ],
  },
];

const CHAR_MAP: Record<string, { color: BrickColorKey; hp: number }> = {
  R: { color: 'ruby', hp: 1 },
  A: { color: 'amber', hp: 1 },
  E: { color: 'emerald', hp: 1 },
  B: { color: 'sapphire', hp: 1 },
  V: { color: 'violet', hp: 1 },
  S: { color: 'steel', hp: 2 },
};

export function countLevelBricks(level: LevelBlueprint): number {
  let count = 0;
  for (const row of level.layout) {
    for (const ch of row) {
      if (CHAR_MAP[ch]) count += 1;
    }
  }
  return count;
}

export function buildLevelBricks(level: LevelBlueprint): Brick[] {
  const cols = Math.max(...level.layout.map((r) => r.length));
  const horizontalMargin = 56;
  const topMargin = 68;
  const gapX = 7;
  const gapY = 7;
  const availableWidth = CANVAS_WIDTH - horizontalMargin * 2;
  const brickWidth = Math.floor((availableWidth - gapX * (cols - 1)) / cols);
  const brickHeight = 25;

  // Center the grid exactly horizontally
  const totalGridWidth = cols * brickWidth + (cols - 1) * gapX;
  const startX = Math.floor((CANVAS_WIDTH - totalGridWidth) / 2);

  const bricks: Brick[] = [];
  let nextId = 1;

  level.layout.forEach((rowStr, rowIndex) => {
    for (let colIndex = 0; colIndex < rowStr.length; colIndex++) {
      const ch = rowStr[colIndex];
      const spec = CHAR_MAP[ch];
      if (!spec) continue;

      bricks.push({
        id: nextId++,
        x: startX + colIndex * (brickWidth + gapX),
        y: topMargin + rowIndex * (brickHeight + gapY),
        width: brickWidth,
        height: brickHeight,
        hp: spec.hp,
        maxHp: spec.hp,
        color: spec.color,
        alive: true,
        hitFlash: 0,
      });
    }
  });

  return bricks;
}
