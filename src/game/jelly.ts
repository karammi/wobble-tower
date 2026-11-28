import Matter from 'matter-js';

export type JellyMood = 'happy' | 'focused' | 'panicking' | 'hero';

export interface JellyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  squashX: number;
  squashY: number;
  squashVel: number;
  facing: number; // -1 left, 1 right
  mood: JellyMood;
  phase: 'idle' | 'leaping' | 'pushing' | 'returning';
  phaseTimer: number;
  cooldownRemaining: number;
  maxCooldown: number;
  targetBodyId: number | null;
  targetSide: number; // -1 or 1
  startX: number;
  startY: number;
  destX: number;
  destY: number;
  pushApplied: boolean;
  hopTimer: number;
}

export function createInitialJelly(pedestalHalfW: number, maxCooldown: number): JellyState {
  const startX = -pedestalHalfW - 42;
  const startY = 8;
  return {
    x: startX,
    y: startY,
    vx: 0,
    vy: 0,
    squashX: 1,
    squashY: 1,
    squashVel: 0,
    facing: 1,
    mood: 'happy',
    phase: 'idle',
    phaseTimer: 0,
    cooldownRemaining: 0,
    maxCooldown,
    targetBodyId: null,
    targetSide: 1,
    startX,
    startY,
    destX: startX,
    destY: startY,
    pushApplied: false,
    hopTimer: 0,
  };
}

export function triggerJellyAssist(
  jelly: JellyState,
  placedBodies: Matter.Body[],
  towerCenterX: number
): boolean {
  if (jelly.cooldownRemaining > 0 || jelly.phase !== 'idle' || placedBodies.length === 0) {
    return false;
  }

  // Pick the block most in need of stabilization (highest instability score = tilt + offset + height)
  let bestBody = placedBodies[placedBodies.length - 1];
  let bestRisk = -1;

  for (const body of placedBodies) {
    const offset = Math.abs(body.position.x - towerCenterX);
    const tilt = Math.abs(body.angle);
    const speed = Matter.Vector.magnitude(body.velocity) + Math.abs(body.angularVelocity) * 28;
    const heightWeight = Math.max(0, -body.position.y) * 0.08;
    const risk = tilt * 120 + offset * 0.65 + speed * 14 + heightWeight;
    if (risk > bestRisk) {
      bestRisk = risk;
      bestBody = body;
    }
  }

  // Push from whichever side points back toward center of mass (or opposes current lean)
  const leanDir =
    Math.abs(bestBody.position.x - towerCenterX) > 6
      ? Math.sign(bestBody.position.x - towerCenterX)
      : bestBody.angle !== 0
      ? Math.sign(bestBody.angle)
      : 1;

  const halfW = (bestBody.bounds.max.x - bestBody.bounds.min.x) / 2;
  const approachSide = leanDir >= 0 ? 1 : -1;

  jelly.phase = 'leaping';
  jelly.phaseTimer = 0;
  jelly.startX = jelly.x;
  jelly.startY = jelly.y;
  jelly.destX = bestBody.position.x + approachSide * (halfW + 18);
  jelly.destY = bestBody.position.y;
  jelly.targetBodyId = bestBody.id;
  jelly.targetSide = approachSide;
  jelly.facing = -approachSide;
  jelly.mood = 'hero';
  jelly.pushApplied = false;
  jelly.squashX = 0.72;
  jelly.squashY = 1.38;
  return true;
}

export interface JellyUpdateResult {
  pushedPoint: { x: number; y: number } | null;
}

export function updateJelly(
  jelly: JellyState,
  dt: number,
  placedBodies: Matter.Body[],
  towerCenterX: number,
  instability: number,
  pedestalHalfW: number
): JellyUpdateResult {
  let pushedPoint: { x: number; y: number } | null = null;

  if (jelly.cooldownRemaining > 0) {
    jelly.cooldownRemaining = Math.max(0, jelly.cooldownRemaining - dt);
  }

  // Spring back squash & stretch smoothly toward 1,1
  const springForce = (1 - jelly.squashX) * 28;
  jelly.squashVel = (jelly.squashVel + springForce * dt) * Math.exp(-8.5 * dt);
  jelly.squashX = Math.max(0.58, Math.min(1.48, jelly.squashX + jelly.squashVel * dt * 12));
  jelly.squashY = 1 / Math.max(0.65, jelly.squashX);

  const homeX = -pedestalHalfW - 44;
  const homeY = 8;

  if (jelly.phase === 'idle') {
    jelly.hopTimer += dt * (instability > 0.55 ? 7.5 : 3.4);
    const hopWave = Math.abs(Math.sin(jelly.hopTimer));
    jelly.x += (homeX - jelly.x) * Math.min(1, dt * 6);
    jelly.y = homeY - hopWave * (instability > 0.55 ? 18 : 10);
    jelly.facing = 1;

    if (hopWave < 0.08) {
      jelly.squashX = 1.18;
      jelly.squashY = 0.85;
    }

    jelly.mood = instability > 0.6 ? 'panicking' : instability > 0.3 ? 'focused' : 'happy';
  } else if (jelly.phase === 'leaping') {
    jelly.phaseTimer += dt;
    const duration = 0.28;
    const t = Math.min(1, jelly.phaseTimer / duration);

    // Track target body dynamically if still present
    const target = placedBodies.find((b) => b.id === jelly.targetBodyId);
    if (target) {
      const halfW = (target.bounds.max.x - target.bounds.min.x) / 2;
      jelly.destX = target.position.x + jelly.targetSide * (halfW + 16);
      jelly.destY = target.position.y;
    }

    const ease = 1 - Math.pow(1 - t, 2.2);
    const arcLift = Math.sin(t * Math.PI) * 58;
    jelly.x = jelly.startX + (jelly.destX - jelly.startX) * ease;
    jelly.y = jelly.startY + (jelly.destY - jelly.startY) * ease - arcLift;

    if (t >= 1) {
      jelly.phase = 'pushing';
      jelly.phaseTimer = 0;
      jelly.squashX = 1.42;
      jelly.squashY = 0.7;
    }
  } else if (jelly.phase === 'pushing') {
    jelly.phaseTimer += dt;
    const target = placedBodies.find((b) => b.id === jelly.targetBodyId);

    if (!jelly.pushApplied && target) {
      jelly.pushApplied = true;
      // Nudge target back toward center of mass & dampen angular wobble across upper blocks
      const pushDir = -jelly.targetSide;
      const dx = towerCenterX - target.position.x;
      const forceMag = Math.min(0.11, 0.055 + Math.abs(dx) * 0.0005);
      Matter.Body.applyForce(target, target.position, {
        x: pushDir * forceMag,
        y: -0.015,
      });
      Matter.Body.setAngularVelocity(target, target.angularVelocity * 0.15);
      Matter.Body.setAngle(target, target.angle * 0.55);

      // Gentle stabilization damping on neighboring top blocks
      for (const b of placedBodies) {
        Matter.Body.setAngularVelocity(b, b.angularVelocity * 0.45);
        Matter.Body.setVelocity(b, {
          x: b.velocity.x * 0.55,
          y: b.velocity.y * 0.75,
        });
      }

      pushedPoint = { x: jelly.x, y: jelly.y };
    }

    if (jelly.phaseTimer >= 0.24) {
      jelly.phase = 'returning';
      jelly.phaseTimer = 0;
      jelly.startX = jelly.x;
      jelly.startY = jelly.y;
      jelly.cooldownRemaining = jelly.maxCooldown;
      jelly.squashX = 0.76;
      jelly.squashY = 1.32;
    }
  } else if (jelly.phase === 'returning') {
    jelly.phaseTimer += dt;
    const duration = 0.34;
    const t = Math.min(1, jelly.phaseTimer / duration);
    const arcLift = Math.sin(t * Math.PI) * 44;
    jelly.x = jelly.startX + (homeX - jelly.startX) * t;
    jelly.y = jelly.startY + (homeY - jelly.startY) * t - arcLift;

    if (t >= 1) {
      jelly.phase = 'idle';
      jelly.phaseTimer = 0;
      jelly.squashX = 1.28;
      jelly.squashY = 0.78;
      jelly.mood = 'happy';
    }
  }

  return { pushedPoint };
}

export function drawJelly(
  ctx: CanvasRenderingContext2D,
  jelly: JellyState,
  lookTarget: { x: number; y: number }
) {
  ctx.save();
  ctx.translate(jelly.x, jelly.y);

  // Ground shadow when near pedestal
  if (jelly.phase === 'idle') {
    const heightAboveBase = Math.max(0, 8 - jelly.y);
    const shadowScale = Math.max(0.45, 1 - heightAboveBase * 0.02);
    ctx.save();
    ctx.translate(0, 22 + heightAboveBase);
    ctx.scale(shadowScale * jelly.squashX, 0.3);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.scale(jelly.squashX, jelly.squashY);

  // Ready aura ring when Jelly Assist is ready
  if (jelly.cooldownRemaining === 0 && jelly.phase === 'idle') {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Squishy rounded bell-blob silhouette
  const r = 20;
  ctx.beginPath();
  ctx.moveTo(-r, 16);
  ctx.bezierCurveTo(-r - 3, 2, -r + 2, -r, 0, -r);
  ctx.bezierCurveTo(r - 2, -r, r + 3, 2, r, 16);
  ctx.quadraticCurveTo(0, 21, -r, 16);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -r, 0, 20);
  grad.addColorStop(0, jelly.cooldownRemaining === 0 ? '#34D399' : '#6EE7B7');
  grad.addColorStop(1, jelly.cooldownRemaining === 0 ? '#059669' : '#10B981');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#065F46';
  ctx.stroke();

  // Specular jelly highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-7, -9, 5.5, 3.2, -0.45, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes tracking lookTarget
  const dx = lookTarget.x - jelly.x;
  const dy = lookTarget.y - jelly.y;
  const angle = Math.atan2(dy, dx);
  const pupilX = Math.cos(angle) * 2.1;
  const pupilY = Math.sin(angle) * 2.1;

  const eyeRadius = jelly.mood === 'panicking' ? 4.8 : 4.0;
  for (const ex of [-6.5, 6.5]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, -1, eyeRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#064E3B';
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(ex + pupilX, -1 + pupilY, jelly.mood === 'panicking' ? 1.6 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth expression
  ctx.strokeStyle = '#064E3B';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (jelly.mood === 'panicking') {
    ctx.arc(0, 7, 3.5, 0, Math.PI * 2);
  } else if (jelly.mood === 'hero') {
    ctx.moveTo(-4, 6);
    ctx.lineTo(4, 6);
  } else {
    ctx.arc(0, 4.5, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.stroke();

  ctx.restore();
}
