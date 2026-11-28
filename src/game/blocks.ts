import Matter from 'matter-js';
import type { BlockBlueprint, BlockMaterial, BlockShape, DifficultyConfig } from './types';

export interface MaterialVisual {
  label: string;
  shortTag: string;
  fill: string;
  fillLight: string;
  stroke: string;
  textColor: string;
  particleColors: string[];
  scoreMultiplier: number;
  basePoints: number;
  friction: number;
  frictionStatic: number;
  restitution: number;
  density: number;
}

export const MATERIAL_CONFIG: Record<BlockMaterial, MaterialVisual> = {
  wood: {
    label: 'Timber',
    shortTag: 'BALANCED',
    fill: '#E59F52',
    fillLight: '#F3BA78',
    stroke: '#A46424',
    textColor: '#3D2106',
    particleColors: ['#E59F52', '#F3BA78', '#B87333'],
    scoreMultiplier: 1.0,
    basePoints: 100,
    friction: 0.68,
    frictionStatic: 0.85,
    restitution: 0.1,
    density: 0.0022,
  },
  ice: {
    label: 'Glacier Ice',
    shortTag: 'SLIPPERY',
    fill: '#67D4F5',
    fillLight: '#B4ECFC',
    stroke: '#0E7490',
    textColor: '#083344',
    particleColors: ['#67D4F5', '#B4ECFC', '#E0F7FE'],
    scoreMultiplier: 1.4,
    basePoints: 130,
    friction: 0.025,
    frictionStatic: 0.04,
    restitution: 0.08,
    density: 0.002,
  },
  anvil: {
    label: 'Forged Iron',
    shortTag: 'HEAVY',
    fill: '#475569',
    fillLight: '#64748B',
    stroke: '#1E293B',
    textColor: '#F8FAFC',
    particleColors: ['#475569', '#94A3B8', '#F59E0B'],
    scoreMultiplier: 1.5,
    basePoints: 140,
    friction: 0.8,
    frictionStatic: 0.95,
    restitution: 0.03,
    density: 0.0078,
  },
  rubber: {
    label: 'Spring Rubber',
    shortTag: 'BOUNCY',
    fill: '#FB567A',
    fillLight: '#FF8DA6',
    stroke: '#9F1239',
    textColor: '#FFF1F2',
    particleColors: ['#FB567A', '#FF8DA6', '#FDE047'],
    scoreMultiplier: 1.45,
    basePoints: 135,
    friction: 0.56,
    frictionStatic: 0.68,
    restitution: 0.78,
    density: 0.0018,
  },
};

export interface PlacedBlockMeta {
  id: string;
  blueprint: BlockBlueprint;
  material: BlockMaterial;
  pointsAwarded: number;
  isPerfect: boolean;
  comboAtPlacement: number;
  placed: boolean;
  hasCollided: boolean;
  settleTimer: number;
  age: number;
  scorePopScale: number; // animates 0 -> 1.2 -> 1 when score stamps onto the block
  fallen: boolean;
}

const SHAPE_SPECS: Record<BlockShape, { w: number; h: number; label: string }> = {
  beam: { w: 126, h: 28, label: 'Long Beam' },
  slab: { w: 88, h: 36, label: 'Wide Slab' },
  cube: { w: 50, h: 50, label: 'Heavy Cube' },
  pillar: { w: 34, h: 78, label: 'Tall Pillar' },
  l_shape: { w: 78, h: 64, label: 'L-Bracket' },
  t_shape: { w: 90, h: 58, label: 'T-Block' },
  wedge: { w: 92, h: 38, label: 'Trapezoid' },
};

export function generateBlueprint(
  difficulty: DifficultyConfig,
  towerLevel: number,
  blockIndex: number
): BlockBlueprint {
  // First block is always a sturdy wood slab or beam so the start feels great
  if (blockIndex === 0) {
    return {
      material: 'wood',
      shape: 'beam',
      width: SHAPE_SPECS.beam.w,
      height: SHAPE_SPECS.beam.h,
      rotationSteps: 0,
      label: 'Starter Beam',
    };
  }

  const levelBoost = Math.min(0.22, (towerLevel - 1) * 0.045);
  const specialRoll = Math.random();
  let material: BlockMaterial = 'wood';

  if (specialRoll < difficulty.specialChance + levelBoost) {
    const specials: BlockMaterial[] = ['ice', 'anvil', 'rubber'];
    material = specials[Math.floor(Math.random() * specials.length)];
  }

  const complexRoll = Math.random();
  let shape: BlockShape;
  if (complexRoll < difficulty.complexShapeChance + levelBoost * 0.7) {
    const complexShapes: BlockShape[] = ['l_shape', 't_shape', 'wedge', 'pillar'];
    shape = complexShapes[Math.floor(Math.random() * complexShapes.length)];
  } else {
    const basicShapes: BlockShape[] = ['beam', 'slab', 'cube'];
    shape = basicShapes[Math.floor(Math.random() * basicShapes.length)];
  }

  // Slight organic width variation on standard rectangular blocks
  const spec = SHAPE_SPECS[shape];
  const jitter = shape === 'beam' || shape === 'slab' ? Math.round((Math.random() - 0.5) * 14) : 0;

  return {
    material,
    shape,
    width: spec.w + jitter,
    height: spec.h,
    rotationSteps: 0,
    label: spec.label,
  };
}

export function createBlockBody(
  blueprint: BlockBlueprint,
  x: number,
  y: number,
  id: string
): Matter.Body {
  const mat = MATERIAL_CONFIG[blueprint.material];
  const commonOpts: Matter.IChamferableBodyDefinition = {
    friction: mat.friction,
    frictionStatic: mat.frictionStatic,
    restitution: mat.restitution,
    density: mat.density,
    frictionAir: 0.008,
    slop: 0.015,
    chamfer: { radius: 3 },
  };

  let body: Matter.Body;
  const { width: w, height: h, shape } = blueprint;

  if (shape === 'l_shape') {
    const thickness = 26;
    const armW = 76;
    const armH = 62;
    const verticalPart = Matter.Bodies.rectangle(-armW / 2 + thickness / 2, 0, thickness, armH, commonOpts);
    const horizontalPart = Matter.Bodies.rectangle(0, armH / 2 - thickness / 2, armW, thickness, commonOpts);
    body = Matter.Body.create({
      parts: [verticalPart, horizontalPart],
      friction: mat.friction,
      frictionStatic: mat.frictionStatic,
      restitution: mat.restitution,
      density: mat.density,
      frictionAir: 0.008,
      slop: 0.015,
    });
  } else if (shape === 't_shape') {
    const thickness = 25;
    const topW = 88;
    const totalH = 56;
    const topBar = Matter.Bodies.rectangle(0, -totalH / 2 + thickness / 2, topW, thickness, commonOpts);
    const stem = Matter.Bodies.rectangle(0, thickness / 2 - 2, thickness, totalH - thickness + 4, commonOpts);
    body = Matter.Body.create({
      parts: [topBar, stem],
      friction: mat.friction,
      frictionStatic: mat.frictionStatic,
      restitution: mat.restitution,
      density: mat.density,
      frictionAir: 0.008,
      slop: 0.015,
    });
  } else if (shape === 'wedge') {
    body = Matter.Bodies.trapezoid(0, 0, w, h, 0.32, commonOpts);
  } else {
    body = Matter.Bodies.rectangle(0, 0, w, h, commonOpts);
  }

  Matter.Body.setPosition(body, { x, y });
  if (blueprint.rotationSteps !== 0) {
    Matter.Body.setAngle(body, (blueprint.rotationSteps * Math.PI) / 2);
  }

  const meta: PlacedBlockMeta = {
    id,
    blueprint,
    material: blueprint.material,
    pointsAwarded: 0,
    isPerfect: false,
    comboAtPlacement: 1,
    placed: false,
    hasCollided: false,
    settleTimer: 0,
    age: 0,
    scorePopScale: 0,
    fallen: false,
  };

  (body as Matter.Body & { plugin: { meta: PlacedBlockMeta } }).plugin = { meta };
  return body;
}

export function getBlockMeta(body: Matter.Body): PlacedBlockMeta | null {
  const plugin = (body as Matter.Body & { plugin?: { meta?: PlacedBlockMeta } }).plugin;
  return plugin?.meta ?? null;
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, vertices: Matter.Vector[]) {
  if (vertices.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let i = 1; i < vertices.length; i++) {
    ctx.lineTo(vertices[i].x, vertices[i].y);
  }
  ctx.closePath();
}

export function drawBlockBody(
  ctx: CanvasRenderingContext2D,
  body: Matter.Body,
  isGhost = false,
  isUnstable = false
) {
  const meta = getBlockMeta(body);
  if (!meta) return;

  const mat = MATERIAL_CONFIG[meta.material];
  const parts = body.parts.length > 1 ? body.parts.slice(1) : [body];

  ctx.save();
  if (isGhost) {
    ctx.globalAlpha = 0.86;
  }

  // Subtle drop shadow under active blocks
  if (!isGhost) {
    ctx.shadowColor = isUnstable ? 'rgba(239, 68, 68, 0.38)' : 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = isUnstable ? 14 : 7;
    ctx.shadowOffsetY = 3;
  }

  // Fill each sub-part polygon
  for (const part of parts) {
    drawPolygonPath(ctx, part.vertices);
    ctx.fillStyle = mat.fill;
    ctx.fill();
  }

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Material surface detailing clipped to each part
  for (const part of parts) {
    ctx.save();
    drawPolygonPath(ctx, part.vertices);
    ctx.clip();

    const bounds = part.bounds;
    const bw = bounds.max.x - bounds.min.x;
    const bh = bounds.max.y - bounds.min.y;

    // Top rim highlight
    ctx.fillStyle = mat.fillLight;
    ctx.globalAlpha = isGhost ? 0.45 : 0.55;
    ctx.fillRect(bounds.min.x, bounds.min.y, bw, Math.max(5, bh * 0.22));
    ctx.globalAlpha = isGhost ? 0.86 : 1;

    if (meta.material === 'ice') {
      // Diagonal frost sheen stripes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bounds.min.x + bw * 0.15, bounds.max.y);
      ctx.lineTo(bounds.min.x + bw * 0.45, bounds.min.y);
      ctx.moveTo(bounds.min.x + bw * 0.55, bounds.max.y);
      ctx.lineTo(bounds.min.x + bw * 0.78, bounds.min.y);
      ctx.stroke();
    } else if (meta.material === 'anvil') {
      // Metallic rivet dots near corners
      ctx.fillStyle = '#94A3B8';
      const cx = (bounds.min.x + bounds.max.x) / 2;
      const cy = (bounds.min.y + bounds.max.y) / 2;
      const rx = Math.max(8, bw * 0.34);
      const ry = Math.max(6, bh * 0.26);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + sx * rx, cy + sy * ry, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (meta.material === 'rubber') {
      // Spring chevron / dot stripes
      ctx.strokeStyle = 'rgba(255, 241, 242, 0.45)';
      ctx.lineWidth = 2;
      const cy = (bounds.min.y + bounds.max.y) / 2;
      ctx.beginPath();
      ctx.moveTo(bounds.min.x + 6, cy);
      ctx.lineTo(bounds.max.x - 6, cy);
      ctx.stroke();
    } else {
      // Wood grain subtle lines
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.16)';
      ctx.lineWidth = 1.5;
      const cy = (bounds.min.y + bounds.max.y) / 2;
      ctx.beginPath();
      ctx.moveTo(bounds.min.x + 8, cy + 3);
      ctx.lineTo(bounds.max.x - 8, cy + 3);
      ctx.stroke();
    }

    ctx.restore();

    // Crisp outer stroke
    drawPolygonPath(ctx, part.vertices);
    ctx.lineWidth = isUnstable ? 2.5 : 2;
    ctx.strokeStyle = isUnstable ? '#EF4444' : mat.stroke;
    ctx.stroke();
  }

  // Draw earned score directly UPON the block once placed!
  if (!isGhost && meta.placed && meta.pointsAwarded > 0) {
    const scale = meta.scorePopScale > 0 ? meta.scorePopScale : 1;
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.scale(scale, scale);

    const scoreText = meta.isPerfect ? `★ +${meta.pointsAwarded}` : `+${meta.pointsAwarded}`;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textWidth = ctx.measureText(scoreText).width;
    const pillW = textWidth + 12;
    const pillH = 18;

    ctx.fillStyle = meta.isPerfect ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.86)';
    ctx.beginPath();
    ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 5);
    ctx.fill();

    if (meta.isPerfect) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    ctx.fillStyle = meta.isPerfect ? '#FDE047' : '#0F172A';
    ctx.fillText(scoreText, 0, 0.5);
    ctx.restore();
  } else if (isGhost) {
    // Show material cue tag right on the hovering block
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = mat.textColor;
    ctx.fillText(mat.shortTag, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}
