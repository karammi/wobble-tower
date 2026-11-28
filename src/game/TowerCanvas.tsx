import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import Matter from 'matter-js';
import {
  createBlockBody,
  drawBlockBody,
  generateBlueprint,
  getBlockMeta,
  MATERIAL_CONFIG,
} from './blocks';
import {
  createInitialJelly,
  drawJelly,
  triggerJellyAssist,
  updateJelly,
  type JellyState,
} from './jelly';
import { sound } from './sound';
import type {
  BlockBlueprint,
  DifficultyConfig,
  GameOverReason,
  GameState,
  HudSnapshot,
  RunSummary,
} from './types';

export interface TowerCanvasHandle {
  setMoveLeft: (active: boolean) => void;
  setMoveRight: (active: boolean) => void;
  rotatePending: () => void;
  dropPending: () => void;
  triggerJelly: () => void;
  resetRun: () => void;
}

interface TowerCanvasProps {
  gameState: GameState;
  difficulty: DifficultyConfig;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
}

interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  age: number;
  maxAge: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rotation: number;
  vRot: number;
  shape: 'circle' | 'square';
}

const WORLD_WIDTH = 560;
const PEDESTAL_TOP_Y = 10;
const PIXELS_PER_METER = 32;
const ABYSS_Y = 155;
const ROUND_DURATION_SEC = 60;

export const TowerCanvas = forwardRef<TowerCanvasHandle, TowerCanvasProps>(
  function TowerCanvas({ gameState, difficulty, onHudUpdate, onGameOver }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    const gameStateRef = useRef<GameState>(gameState);
    gameStateRef.current = gameState;

    const difficultyRef = useRef<DifficultyConfig>(difficulty);
    difficultyRef.current = difficulty;

    const callbacksRef = useRef({ onHudUpdate, onGameOver });
    callbacksRef.current = { onHudUpdate, onGameOver };

    // Mutable simulation state held in a single ref to avoid React re-render overhead at 60fps
    const simRef = useRef<{
      engine: Matter.Engine;
      pedestal: Matter.Body;
      activeBlocks: Matter.Body[];
      activeDroppingBody: Matter.Body | null;
      pendingBlueprint: BlockBlueprint;
      nextBlueprint: BlockBlueprint;
      pendingX: number;
      pendingTargetX: number;
      moveLeftHeld: boolean;
      moveRightHeld: boolean;
      dropCooldownUntil: number;
      timeRemaining: number;
      score: number;
      combo: number;
      maxCombo: number;
      perfectCount: number;
      blocksPlaced: number;
      fallenBlocks: number;
      blockSequence: number;
      towerLevel: number;
      heightMeters: number;
      peakHeightMeters: number;
      minSurvivalHeightMeters: number;
      belowHeightTimer: number;
      cameraY: number;
      shakeMag: number;
      timeScale: number;
      wasSlowMo: boolean;
      instability: number;
      windForce: number;
      windPhase: number;
      tremorTimer: number;
      jelly: JellyState;
      popups: FloatingPopup[];
      particles: Particle[];
      popupIdSeq: number;
      lastEventText: string | null;
      eventTextTimer: number;
      ended: boolean;
      hudSyncAccum: number;
      viewScale: number;
      viewWidth: number;
      viewHeight: number;
    } | null>(null);

    const spawnParticles = useCallback(
      (x: number, y: number, colors: string[], count: number, speedScale = 1) => {
        const sim = simRef.current;
        if (!sim) return;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = (65 + Math.random() * 190) * speedScale;
          sim.particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 65 * speedScale,
            size: 3.5 + Math.random() * 5,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 0,
            maxLife: 0.48 + Math.random() * 0.45,
            rotation: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 10,
            shape: Math.random() > 0.4 ? 'square' : 'circle',
          });
        }
      },
      []
    );

    const addPopup = useCallback(
      (x: number, y: number, text: string, color: string, subtext?: string) => {
        const sim = simRef.current;
        if (!sim) return;
        sim.popupIdSeq += 1;
        sim.popups.push({
          id: sim.popupIdSeq,
          x,
          y,
          text,
          subtext,
          color,
          age: 0,
          maxAge: 1.25,
        });
      },
      []
    );

    const initSimulation = useCallback(
      (diff: DifficultyConfig) => {
        const engine = Matter.Engine.create({
          gravity: { x: 0, y: diff.gravityY, scale: 0.001 },
          positionIterations: 10,
          velocityIterations: 8,
        });

        const pedestal = Matter.Bodies.rectangle(
          0,
          PEDESTAL_TOP_Y + 18,
          diff.pedestalWidth,
          36,
          {
            isStatic: true,
            friction: 0.85,
            frictionStatic: 0.95,
            restitution: 0.05,
            chamfer: { radius: 4 },
            label: 'pedestal',
          }
        );

        Matter.World.add(engine.world, pedestal);

        const firstBp = generateBlueprint(diff, 1, 0);
        const secondBp = generateBlueprint(diff, 1, 1);

        // Collision audio & impact juice
        Matter.Events.on(engine, 'collisionStart', (event) => {
          const sim = simRef.current;
          if (!sim || sim.ended) return;

          for (const pair of event.pairs) {
            const { bodyA, bodyB } = pair;
            const metaA = getBlockMeta(bodyA);
            const metaB = getBlockMeta(bodyB);

            const relVx = bodyA.velocity.x - bodyB.velocity.x;
            const relVy = bodyA.velocity.y - bodyB.velocity.y;
            const impactSpeed = Math.hypot(relVx, relVy);

            for (const [body, meta] of [
              [bodyA, metaA],
              [bodyB, metaB],
            ] as const) {
              if (!meta) continue;
              if (!meta.hasCollided && impactSpeed > 1.2) {
                meta.hasCollided = true;
                sound.playLand(meta.material, impactSpeed);

                const contact = pair.collision.supports[0] ?? body.position;
                const mat = MATERIAL_CONFIG[meta.material];

                if (meta.material === 'anvil' && impactSpeed > 3.2) {
                  sim.shakeMag = Math.max(sim.shakeMag, Math.min(13, impactSpeed * 1.45));
                  spawnParticles(contact.x, contact.y, mat.particleColors, 12, 1.15);
                } else if (meta.material === 'rubber' && impactSpeed > 2.4) {
                  spawnParticles(contact.x, contact.y, mat.particleColors, 9, 1.0);
                } else if (impactSpeed > 3) {
                  spawnParticles(contact.x, contact.y, mat.particleColors, 6, 0.7);
                }
              }
            }
          }
        });

        simRef.current = {
          engine,
          pedestal,
          activeBlocks: [],
          activeDroppingBody: null,
          pendingBlueprint: firstBp,
          nextBlueprint: secondBp,
          pendingX: 0,
          pendingTargetX: 0,
          moveLeftHeld: false,
          moveRightHeld: false,
          dropCooldownUntil: 0,
          timeRemaining: ROUND_DURATION_SEC,
          score: 0,
          combo: 1,
          maxCombo: 1,
          perfectCount: 0,
          blocksPlaced: 0,
          fallenBlocks: 0,
          blockSequence: 2,
          towerLevel: 1,
          heightMeters: 0,
          peakHeightMeters: 0,
          minSurvivalHeightMeters: 0,
          belowHeightTimer: 0,
          cameraY: -120,
          shakeMag: 0,
          timeScale: 1,
          wasSlowMo: false,
          instability: 0,
          windForce: 0,
          windPhase: 0,
          tremorTimer: diff.tremorIntervalSec,
          jelly: createInitialJelly(diff.pedestalWidth / 2, diff.jellyCooldownSec),
          popups: [],
          particles: [],
          popupIdSeq: 0,
          lastEventText: null,
          eventTextTimer: 0,
          ended: false,
          hudSyncAccum: 0,
          viewScale: 1,
          viewWidth: 560,
          viewHeight: 640,
        };

        // Immediately sync HUD on reset
        callbacksRef.current.onHudUpdate({
          timeRemaining: ROUND_DURATION_SEC,
          score: 0,
          heightMeters: 0,
          peakHeightMeters: 0,
          minSurvivalHeightMeters: 0,
          blocksPlaced: 0,
          fallenBlocks: 0,
          combo: 1,
          maxCombo: 1,
          towerLevel: 1,
          instability: 0,
          isSlowMo: false,
          windForce: 0,
          jellyCooldownRemaining: 0,
          jellyMaxCooldown: diff.jellyCooldownSec,
          jellyActive: false,
          nextBlock: secondBp,
          currentBlock: firstBp,
          lastEventText: null,
        });
      },
      [spawnParticles]
    );

    // Initialize or reinitialize when difficulty changes in TITLE_MENU
    useEffect(() => {
      initSimulation(difficulty);
    }, [difficulty, initSimulation]);

    const getDropY = (sim: NonNullable<typeof simRef.current>) => {
      const towerTopY = PEDESTAL_TOP_Y - sim.heightMeters * PIXELS_PER_METER;
      return towerTopY - 195;
    };

    const doDropPending = useCallback(() => {
      const sim = simRef.current;
      if (!sim || sim.ended || gameStateRef.current !== 'PLAYING') return;
      const now = performance.now();
      if (now < sim.dropCooldownUntil) return;
      if (sim.activeDroppingBody && !getBlockMeta(sim.activeDroppingBody)?.hasCollided) {
        return; // Wait until previous block makes initial contact or settles briefly
      }

      sound.unlock();
      sound.playDrop();

      const dropY = getDropY(sim);
      const bodyId = `blk-${sim.blockSequence}`;
      const body = createBlockBody(sim.pendingBlueprint, sim.pendingX, dropY, bodyId);
      Matter.Body.setVelocity(body, { x: 0, y: 2.2 });
      Matter.World.add(sim.engine.world, body);

      sim.activeBlocks.push(body);
      sim.activeDroppingBody = body;
      sim.dropCooldownUntil = now + difficultyRef.current.dropCooldownMs;

      // Advance blueprint queue
      sim.pendingBlueprint = sim.nextBlueprint;
      sim.nextBlueprint = generateBlueprint(
        difficultyRef.current,
        sim.towerLevel,
        sim.blockSequence
      );
      sim.blockSequence += 1;
    }, []);

    const doRotatePending = useCallback(() => {
      const sim = simRef.current;
      if (!sim || sim.ended || gameStateRef.current !== 'PLAYING') return;
      sound.unlock();
      sound.playRotate();
      sim.pendingBlueprint = {
        ...sim.pendingBlueprint,
        rotationSteps: (sim.pendingBlueprint.rotationSteps + 1) % 4,
      };
    }, []);

    const doTriggerJelly = useCallback(() => {
      const sim = simRef.current;
      if (!sim || sim.ended || gameStateRef.current !== 'PLAYING') return;
      const placed = sim.activeBlocks.filter((b) => {
        const m = getBlockMeta(b);
        return m && m.placed && !m.fallen;
      });
      if (placed.length === 0) return;

      const towerCenterX =
        placed.reduce((acc, b) => acc + b.position.x, 0) / placed.length;

      const launched = triggerJellyAssist(sim.jelly, placed, towerCenterX);
      if (launched) {
        sound.unlock();
        sound.playJellyAssist();
        sim.lastEventText = 'Jelly Assist!';
        sim.eventTextTimer = 1.6;
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        setMoveLeft: (active: boolean) => {
          if (simRef.current) simRef.current.moveLeftHeld = active;
        },
        setMoveRight: (active: boolean) => {
          if (simRef.current) simRef.current.moveRightHeld = active;
        },
        rotatePending: doRotatePending,
        dropPending: doDropPending,
        triggerJelly: doTriggerJelly,
        resetRun: () => initSimulation(difficultyRef.current),
      }),
      [doDropPending, doRotatePending, doTriggerJelly, initSimulation]
    );

    // Keyboard Controls
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (gameStateRef.current !== 'PLAYING') return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        const sim = simRef.current;
        if (!sim) return;

        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          e.preventDefault();
          sim.moveLeftHeld = true;
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          e.preventDefault();
          sim.moveRightHeld = true;
        } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 's' || e.key === 'S' || e.key === 'Enter') {
          e.preventDefault();
          doDropPending();
        } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          doRotatePending();
        } else if (e.key === 'j' || e.key === 'J' || e.key === 'e' || e.key === 'E') {
          e.preventDefault();
          doTriggerJelly();
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        const sim = simRef.current;
        if (!sim) return;
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          sim.moveLeftHeld = false;
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          sim.moveRightHeld = false;
        }
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, [doDropPending, doRotatePending, doTriggerJelly]);

    // Main 60fps simulation + Canvas 2D render loop
    useEffect(() => {
      let rafId = 0;
      let lastTime = performance.now();

      const finishGame = (reason: GameOverReason) => {
        const sim = simRef.current;
        if (!sim || sim.ended) return;
        sim.ended = true;

        const stabilityBonus =
          reason === 'TIME_UP' ? Math.round(sim.heightMeters * 18) : 0;
        const finalScore = sim.score + stabilityBonus;
        sim.score = finalScore;

        sound.playGameOver(reason === 'TIME_UP');

        if (reason === 'TIME_UP') {
          spawnParticles(
            0,
            PEDESTAL_TOP_Y - sim.heightMeters * PIXELS_PER_METER - 40,
            ['#FF5A36', '#10B981', '#FACC15', '#3B82F6'],
            42,
            1.4
          );
        }

        callbacksRef.current.onGameOver({
          score: finalScore,
          heightMeters: Math.round(sim.heightMeters * 10) / 10,
          peakHeightMeters: Math.round(sim.peakHeightMeters * 10) / 10,
          blocksPlaced: sim.blocksPlaced,
          maxCombo: sim.maxCombo,
          perfectCount: sim.perfectCount,
          towerLevel: sim.towerLevel,
          difficulty: difficultyRef.current.id,
          reason,
          stabilityBonus,
        });
      };

      const step = (now: number) => {
        const rawDt = Math.min(0.033, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const canvas = canvasRef.current;
        const container = containerRef.current;
        const sim = simRef.current;

        if (canvas && container && sim) {
          const rect = container.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const cssW = Math.max(280, Math.floor(rect.width));
          const cssH = Math.max(360, Math.floor(rect.height));

          if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
            canvas.width = Math.floor(cssW * dpr);
            canvas.height = Math.floor(cssH * dpr);
          }

          sim.viewWidth = cssW;
          sim.viewHeight = cssH;
          sim.viewScale = cssW / WORLD_WIDTH;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            const diff = difficultyRef.current;

            if (gameStateRef.current === 'PLAYING' && !sim.ended) {
              // 1. Update Countdown Timer (real-time seconds, unaffected by slow-mo so 60s rule stays fair)
              sim.timeRemaining = Math.max(0, sim.timeRemaining - rawDt);
              if (sim.timeRemaining <= 0) {
                finishGame('TIME_UP');
              }

              // 2. Aiming Movement (Keyboard / Held Touch Buttons)
              const moveSpeed = 290;
              const maxAimX = Math.max(185, diff.pedestalWidth * 0.85 + 75);
              if (sim.moveLeftHeld) {
                sim.pendingTargetX -= moveSpeed * rawDt;
              }
              if (sim.moveRightHeld) {
                sim.pendingTargetX += moveSpeed * rawDt;
              }
              sim.pendingTargetX = Math.max(-maxAimX, Math.min(maxAimX, sim.pendingTargetX));
              sim.pendingX += (sim.pendingTargetX - sim.pendingX) * Math.min(1, rawDt * 22);

              // 3. Wind & Micro-Tremors scaled by Difficulty & App Tower Level
              if (diff.windStrength > 0 && (diff.id !== 'normal' || sim.towerLevel >= 2)) {
                sim.windPhase += rawDt * 0.75;
                const levelWindFactor = 1 + (sim.towerLevel - 1) * 0.18;
                sim.windForce = Math.sin(sim.windPhase) * diff.windStrength * levelWindFactor;
              } else {
                sim.windForce = 0;
              }

              if (diff.tremorIntervalSec > 0 && sim.blocksPlaced >= 2) {
                sim.tremorTimer -= rawDt;
                if (sim.tremorTimer <= 0) {
                  sim.tremorTimer = diff.tremorIntervalSec;
                  sim.shakeMag = Math.max(sim.shakeMag, 9);
                  sim.lastEventText = 'Seismic Tremor!';
                  sim.eventTextTimer = 1.5;
                  for (const b of sim.activeBlocks) {
                    const meta = getBlockMeta(b);
                    if (meta?.placed && !meta.fallen) {
                      Matter.Body.applyForce(b, b.position, {
                        x: (Math.random() > 0.5 ? 1 : -1) * 0.018,
                        y: 0,
                      });
                    }
                  }
                }
              }

              // 4. Measure Tower Instability for Slow-Motion Effect
              let maxTilt = 0;
              let maxSpeed = 0;
              let fallingCount = 0;
              const placedList: Matter.Body[] = [];

              for (const b of sim.activeBlocks) {
                const meta = getBlockMeta(b);
                if (!meta || meta.fallen) continue;

                // Apply wind force to elevated blocks
                if (sim.windForce !== 0 && b.position.y < -40) {
                  const heightFactor = Math.min(2.2, (-b.position.y) / 140);
                  Matter.Body.applyForce(b, b.position, {
                    x: sim.windForce * heightFactor * b.mass,
                    y: 0,
                  });
                }

                if (meta.placed) {
                  placedList.push(b);
                  // Distance from right angle (0, 90, 180, 270) for tilt check
                  const modAngle = Math.abs(((b.angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
                  const tilt = Math.min(modAngle, Math.PI / 2 - modAngle);
                  maxTilt = Math.max(maxTilt, tilt);
                  const speed = Matter.Vector.magnitude(b.velocity) + Math.abs(b.angularVelocity) * 14;
                  maxSpeed = Math.max(maxSpeed, speed);
                  if (b.position.y > PEDESTAL_TOP_Y + 20) {
                    fallingCount += 1;
                  }
                }
              }

              const tiltRisk = Math.min(1, maxTilt / 0.48);
              const motionRisk = Math.min(1, maxSpeed / 5.5);
              const rawInstability =
                placedList.length >= 2
                  ? Math.min(1, tiltRisk * 0.65 + motionRisk * 0.45 + fallingCount * 0.35)
                  : 0;
              sim.instability += (rawInstability - sim.instability) * Math.min(1, rawDt * 8);

              const shouldSlowMo =
                (placedList.length >= 2 && sim.instability > 0.78) || fallingCount >= 1;
              const targetScale = shouldSlowMo ? 0.3 : 1.0;
              sim.timeScale += (targetScale - sim.timeScale) * Math.min(1, rawDt * 9);

              if (shouldSlowMo && !sim.wasSlowMo) {
                sim.wasSlowMo = true;
                sound.playSlowMo();
                sim.lastEventText = 'Wobble Alert!';
                sim.eventTextTimer = 1.4;
              } else if (!shouldSlowMo && sim.wasSlowMo && sim.instability < 0.42) {
                sim.wasSlowMo = false;
                sim.lastEventText = 'Clutch Save!';
                sim.eventTextTimer = 1.2;
              }

              // 5. Step Matter.js Physics Engine with sub-stepping for crisp stability
              const physicsDtMs = rawDt * 1000 * sim.timeScale;
              Matter.Engine.update(sim.engine, Math.min(16.67, physicsDtMs));

              // 6. Check Block Settling, Scoring, Height, and Abyss Falls
              let highestY = PEDESTAL_TOP_Y;
              let towerSumX = 0;

              for (let i = sim.activeBlocks.length - 1; i >= 0; i--) {
                const body = sim.activeBlocks[i];
                const meta = getBlockMeta(body);
                if (!meta) continue;

                meta.age += rawDt;
                if (meta.scorePopScale > 1) {
                  meta.scorePopScale = Math.max(1, meta.scorePopScale - rawDt * 2.2);
                }

                // Check abyss fall
                if (body.position.y > ABYSS_Y && !meta.fallen) {
                  meta.fallen = true;
                  const mat = MATERIAL_CONFIG[meta.material];
                  spawnParticles(body.position.x, ABYSS_Y - 25, mat.particleColors, 22, 1.35);
                  sound.playShatter();
                  sim.shakeMag = Math.max(sim.shakeMag, 8);

                  if (meta.placed) {
                    sim.fallenBlocks += 1;
                    addPopup(body.position.x, ABYSS_Y - 60, 'TUMBLED!', '#EF4444');
                  } else {
                    addPopup(body.position.x, ABYSS_Y - 60, 'MISSED', '#64748B');
                  }
                  sim.combo = 1;

                  Matter.World.remove(sim.engine.world, body);
                  sim.activeBlocks.splice(i, 1);
                  if (sim.activeDroppingBody?.id === body.id) {
                    sim.activeDroppingBody = null;
                  }
                  continue;
                }

                // Check settling for newly dropped blocks
                if (!meta.placed && body.position.y < PEDESTAL_TOP_Y + 5) {
                  const linearSpeed = Matter.Vector.magnitude(body.velocity);
                  const angSpeed = Math.abs(body.angularVelocity);

                  if (meta.hasCollided && linearSpeed < 0.72 && angSpeed < 0.045) {
                    meta.settleTimer += rawDt;
                  } else if (meta.hasCollided && meta.age > 2.1 && linearSpeed < 1.5) {
                    meta.settleTimer += rawDt * 1.5;
                  } else {
                    meta.settleTimer = Math.max(0, meta.settleTimer - rawDt * 0.5);
                  }

                  if (meta.settleTimer >= 0.32) {
                    meta.placed = true;
                    sim.blocksPlaced += 1;
                    if (sim.activeDroppingBody?.id === body.id) {
                      sim.activeDroppingBody = null;
                    }

                    // Determine balance / perfect placement
                    const otherPlaced = sim.activeBlocks.filter(
                      (b) => b.id !== body.id && getBlockMeta(b)?.placed && !getBlockMeta(b)?.fallen
                    );
                    const refCenterX =
                      otherPlaced.length > 0
                        ? otherPlaced.reduce((sum, b) => sum + b.position.x, 0) / otherPlaced.length
                        : 0;

                    const xDiff = Math.abs(body.position.x - refCenterX);
                    const modAngle = Math.abs(((body.angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
                    const tilt = Math.min(modAngle, Math.PI / 2 - modAngle);

                    const isPerfect = xDiff < 20 && tilt < 0.085;
                    const isGood = xDiff < 48 && tilt < 0.24;

                    if (isPerfect) {
                      sim.combo = Math.min(8, sim.combo + 1);
                      sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
                      sim.perfectCount += 1;
                      sim.jelly.cooldownRemaining = Math.max(0, sim.jelly.cooldownRemaining - 1.5);
                      sound.playPerfect(sim.combo);
                      spawnParticles(
                        body.position.x,
                        body.position.y - 10,
                        ['#FACC15', '#FDE047', '#FF5A36', '#FFFFFF'],
                        18,
                        1.15
                      );
                    } else if (isGood) {
                      sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
                      sound.playPlaced(sim.combo);
                    } else {
                      sim.combo = 1;
                      sound.playPlaced(1);
                    }

                    const mat = MATERIAL_CONFIG[meta.material];
                    const levelBonusMult = 1 + (sim.towerLevel - 1) * 0.1;
                    const perfectBonusMult = isPerfect ? 1.5 : 1.0;
                    const awarded = Math.round(
                      mat.basePoints *
                        diff.scoreMultiplier *
                        sim.combo *
                        perfectBonusMult *
                        levelBonusMult
                    );

                    meta.pointsAwarded = awarded;
                    meta.isPerfect = isPerfect;
                    meta.comboAtPlacement = sim.combo;
                    meta.scorePopScale = 1.45;
                    sim.score += awarded;

                    // Popup right from the block!
                    const tag = isPerfect
                      ? `PERFECT${sim.combo > 1 ? ` ×${sim.combo}` : ''}`
                      : sim.combo > 1
                      ? `COMBO ×${sim.combo}`
                      : mat.label;
                    addPopup(
                      body.position.x,
                      body.position.y - 24,
                      `+${awarded}`,
                      isPerfect ? '#D97706' : '#0F172A',
                      tag
                    );

                    // Level up every 4 placed blocks!
                    const nextLevel = 1 + Math.floor(sim.blocksPlaced / 4);
                    if (nextLevel > sim.towerLevel) {
                      sim.towerLevel = nextLevel;
                      sim.score += 100;
                      sound.playLevelUp();
                      sim.lastEventText = `Tower Level ${nextLevel}!`;
                      sim.eventTextTimer = 2.0;
                      addPopup(0, body.position.y - 54, `LEVEL ${nextLevel} (+100)`, '#2563EB');
                    }
                  }
                }

                if (meta.placed && !meta.fallen) {
                  highestY = Math.min(highestY, body.bounds.min.y);
                  towerSumX += body.position.x;
                }
              }

              // 7. Update Height & Survival Rules
              const newHeight = Math.max(0, (PEDESTAL_TOP_Y - highestY) / PIXELS_PER_METER);
              sim.heightMeters = newHeight;
              if (newHeight > sim.peakHeightMeters) {
                sim.peakHeightMeters = newHeight;
              }
              if (sim.peakHeightMeters >= 3.2) {
                sim.minSurvivalHeightMeters = sim.peakHeightMeters * 0.45;
              }

              // Check collapse conditions
              const survivingPlaced = sim.activeBlocks.filter((b) => {
                const m = getBlockMeta(b);
                return m && m.placed && !m.fallen;
              });

              if (sim.fallenBlocks >= 3 || (sim.blocksPlaced >= 3 && survivingPlaced.length === 0)) {
                finishGame('COLLAPSED');
              } else if (
                sim.minSurvivalHeightMeters > 0 &&
                sim.heightMeters < sim.minSurvivalHeightMeters
              ) {
                sim.belowHeightTimer += rawDt;
                if (sim.belowHeightTimer >= 0.65) {
                  finishGame('HEIGHT_LOST');
                }
              } else {
                sim.belowHeightTimer = Math.max(0, sim.belowHeightTimer - rawDt);
              }

              // 8. Update Jelly Helper
              const towerCenterX =
                survivingPlaced.length > 0
                  ? towerSumX / survivingPlaced.length
                  : 0;
              const jellyRes = updateJelly(
                sim.jelly,
                rawDt,
                survivingPlaced,
                towerCenterX,
                sim.instability,
                diff.pedestalWidth / 2
              );
              if (jellyRes.pushedPoint) {
                sim.score += 50;
                spawnParticles(
                  jellyRes.pushedPoint.x,
                  jellyRes.pushedPoint.y,
                  ['#10B981', '#6EE7B7', '#FFFFFF'],
                  16,
                  1.1
                );
                addPopup(
                  jellyRes.pushedPoint.x,
                  jellyRes.pushedPoint.y - 26,
                  'JELLY SAVE! +50',
                  '#059669'
                );
              }

              // 9. Update Camera, Shake, Popups, Particles
              const targetCamY = Math.min(
                -115,
                PEDESTAL_TOP_Y - sim.heightMeters * PIXELS_PER_METER - 140
              );
              sim.cameraY += (targetCamY - sim.cameraY) * Math.min(1, rawDt * 4.5);
              sim.shakeMag *= Math.exp(-9 * rawDt);
              if (sim.shakeMag < 0.15) sim.shakeMag = 0;

              if (sim.eventTextTimer > 0) {
                sim.eventTextTimer -= rawDt;
                if (sim.eventTextTimer <= 0) sim.lastEventText = null;
              }

              for (let i = sim.popups.length - 1; i >= 0; i--) {
                const p = sim.popups[i];
                p.age += rawDt;
                p.y -= 38 * rawDt;
                if (p.age >= p.maxAge) sim.popups.splice(i, 1);
              }

              for (let i = sim.particles.length - 1; i >= 0; i--) {
                const pt = sim.particles[i];
                pt.life += rawDt;
                pt.x += pt.vx * rawDt;
                pt.y += pt.vy * rawDt;
                pt.vy += 420 * rawDt;
                pt.rotation += pt.vRot * rawDt;
                if (pt.life >= pt.maxLife) sim.particles.splice(i, 1);
              }

              // Sync React HUD at ~15Hz
              sim.hudSyncAccum += rawDt;
              if (sim.hudSyncAccum >= 0.066) {
                sim.hudSyncAccum = 0;
                callbacksRef.current.onHudUpdate({
                  timeRemaining: sim.timeRemaining,
                  score: sim.score,
                  heightMeters: sim.heightMeters,
                  peakHeightMeters: sim.peakHeightMeters,
                  minSurvivalHeightMeters: sim.minSurvivalHeightMeters,
                  blocksPlaced: sim.blocksPlaced,
                  fallenBlocks: sim.fallenBlocks,
                  combo: sim.combo,
                  maxCombo: sim.maxCombo,
                  towerLevel: sim.towerLevel,
                  instability: sim.instability,
                  isSlowMo: sim.wasSlowMo,
                  windForce: sim.windForce,
                  jellyCooldownRemaining: sim.jelly.cooldownRemaining,
                  jellyMaxCooldown: sim.jelly.maxCooldown,
                  jellyActive: sim.jelly.phase !== 'idle',
                  nextBlock: sim.nextBlueprint,
                  currentBlock: sim.pendingBlueprint,
                  lastEventText: sim.lastEventText,
                });
              }
            }

            // ============ RENDERING ============
            ctx.save();
            ctx.scale(dpr, dpr);

            // Sky gradient subtly evolves with height
            const altRatio = Math.min(1, sim.heightMeters / 22);
            const skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
            skyGrad.addColorStop(0, altRatio > 0.5 ? '#DBEAFE' : '#EBF2FA');
            skyGrad.addColorStop(1, '#F8FAFC');
            ctx.fillStyle = skyGrad;
            ctx.fillRect(0, 0, cssW, cssH);

            // World Transform (center X at cssW/2, cameraY at ~68% screen height)
            const shakeX = (Math.random() - 0.5) * sim.shakeMag;
            const shakeY = (Math.random() - 0.5) * sim.shakeMag;
            const screenOriginX = cssW / 2 + shakeX;
            const screenOriginY = cssH * 0.62 + shakeY;

            ctx.save();
            ctx.translate(screenOriginX, screenOriginY);
            ctx.scale(sim.viewScale, sim.viewScale);
            ctx.translate(0, -sim.cameraY);

            const visibleTopY = sim.cameraY - (cssH * 0.65) / sim.viewScale;
            const visibleBottomY = sim.cameraY + (cssH * 0.45) / sim.viewScale;

            // Subtle architectural blueprint height lines every 2 meters
            const startMeter = Math.max(0, Math.floor((PEDESTAL_TOP_Y - visibleBottomY) / PIXELS_PER_METER));
            const endMeter = Math.ceil((PEDESTAL_TOP_Y - visibleTopY) / PIXELS_PER_METER) + 1;

            ctx.lineWidth = 1;
            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';

            for (let m = startMeter; m <= endMeter; m += 2) {
              const lineY = PEDESTAL_TOP_Y - m * PIXELS_PER_METER;
              ctx.strokeStyle = m === 0 ? 'rgba(15, 23, 42, 0.16)' : 'rgba(148, 163, 184, 0.25)';
              ctx.beginPath();
              ctx.moveTo(-WORLD_WIDTH / 2, lineY);
              ctx.lineTo(WORLD_WIDTH / 2, lineY);
              ctx.stroke();

              if (m > 0) {
                ctx.fillStyle = '#64748B';
                ctx.fillText(`${m}m`, -WORLD_WIDTH / 2 + 12, lineY - 8);
              }
            }

            // Wind streaks when wind is active
            if (Math.abs(sim.windForce) > 0.00004) {
              const dir = Math.sign(sim.windForce);
              const tNow = now * 0.001;
              ctx.strokeStyle = 'rgba(59, 130, 246, 0.24)';
              ctx.lineWidth = 2;
              for (let w = 0; w < 5; w++) {
                const wy = visibleTopY + 80 + w * 95;
                const wx = (((tNow * 180 * dir + w * 130) % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH - WORLD_WIDTH / 2;
                ctx.beginPath();
                ctx.moveTo(wx, wy);
                ctx.lineTo(wx + 38 * dir, wy);
                ctx.stroke();
              }
            }

            // Peak Height line
            if (sim.peakHeightMeters >= 1.5) {
              const peakY = PEDESTAL_TOP_Y - sim.peakHeightMeters * PIXELS_PER_METER;
              ctx.save();
              ctx.setLineDash([6, 6]);
              ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(-WORLD_WIDTH / 2 + 44, peakY);
              ctx.lineTo(WORLD_WIDTH / 2 - 14, peakY);
              ctx.stroke();
              ctx.fillStyle = '#2563EB';
              ctx.font = '700 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'right';
              ctx.fillText(`PEAK ${sim.peakHeightMeters.toFixed(1)}m`, WORLD_WIDTH / 2 - 14, peakY - 9);
              ctx.restore();
            }

            // Minimum Survival Height warning line
            if (sim.minSurvivalHeightMeters > 0) {
              const minY = PEDESTAL_TOP_Y - sim.minSurvivalHeightMeters * PIXELS_PER_METER;
              ctx.save();
              ctx.setLineDash([5, 5]);
              ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(-WORLD_WIDTH / 2 + 44, minY);
              ctx.lineTo(WORLD_WIDTH / 2 - 14, minY);
              ctx.stroke();
              ctx.fillStyle = '#DC2626';
              ctx.font = '700 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'right';
              ctx.fillText(`MIN ${sim.minSurvivalHeightMeters.toFixed(1)}m`, WORLD_WIDTH / 2 - 14, minY + 11);
              ctx.restore();
            }

            // Pedestal & Architectural Plinth
            const pw = diff.pedestalWidth;
            ctx.fillStyle = '#CBD5E1';
            ctx.fillRect(-pw * 0.34, PEDESTAL_TOP_Y + 34, pw * 0.68, 220);

            ctx.fillStyle = '#1E293B';
            ctx.beginPath();
            ctx.roundRect(-pw / 2, PEDESTAL_TOP_Y, pw, 36, 6);
            ctx.fill();

            ctx.fillStyle = '#334155';
            ctx.fillRect(-pw / 2 + 6, PEDESTAL_TOP_Y + 3, pw - 12, 6);

            // Center alignment tick on pedestal
            ctx.fillStyle = '#FF5A36';
            ctx.fillRect(-2, PEDESTAL_TOP_Y, 4, 10);

            // Pending Aiming Block + Plumb Drop Guide (only during PLAYING)
            if (gameStateRef.current === 'PLAYING' && !sim.ended) {
              const dropY = getDropY(sim);
              const bobY = Math.sin(now * 0.005) * 3;
              const ghostBody = createBlockBody(
                sim.pendingBlueprint,
                sim.pendingX,
                dropY + bobY,
                'preview'
              );

              // Plumb line alignment guide
              ctx.save();
              ctx.setLineDash([4, 6]);
              ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(sim.pendingX, dropY + 24);
              ctx.lineTo(sim.pendingX, PEDESTAL_TOP_Y);
              ctx.stroke();
              ctx.restore();

              drawBlockBody(ctx, ghostBody, true, false);
            }

            // Active Physics Blocks
            for (const body of sim.activeBlocks) {
              const modAngle = Math.abs(((body.angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
              const tilt = Math.min(modAngle, Math.PI / 2 - modAngle);
              const isUnstable = tilt > 0.32 && sim.instability > 0.55;
              drawBlockBody(ctx, body, false, isUnstable);
            }

            // Jelly Helper Character
            const lookTarget = sim.activeDroppingBody
              ? sim.activeDroppingBody.position
              : { x: sim.pendingX, y: getDropY(sim) };
            drawJelly(ctx, sim.jelly, lookTarget);

            // Particles
            for (const pt of sim.particles) {
              const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.translate(pt.x, pt.y);
              ctx.rotate(pt.rotation);
              ctx.fillStyle = pt.color;
              if (pt.shape === 'circle') {
                ctx.beginPath();
                ctx.arc(0, 0, pt.size / 2, 0, Math.PI * 2);
                ctx.fill();
              } else {
                ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
              }
              ctx.restore();
            }

            // Rising Score Popups
            for (const pop of sim.popups) {
              const t = pop.age / pop.maxAge;
              const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';

              ctx.font = '800 18px "Bricolage Grotesque", sans-serif';
              ctx.lineWidth = 4;
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
              ctx.strokeText(pop.text, pop.x, pop.y);
              ctx.fillStyle = pop.color;
              ctx.fillText(pop.text, pop.x, pop.y);

              if (pop.subtext) {
                ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
                ctx.strokeText(pop.subtext, pop.x, pop.y + 16);
                ctx.fillStyle = '#334155';
                ctx.fillText(pop.subtext, pop.x, pop.y + 16);
              }
              ctx.restore();
            }

            ctx.restore(); // End world transform

            // Slow-Motion dramatic edge vignette
            if (sim.timeScale < 0.75) {
              const intensity = Math.min(0.45, (1 - sim.timeScale) * 0.62);
              const vig = ctx.createRadialGradient(
                cssW / 2,
                cssH / 2,
                cssW * 0.25,
                cssW / 2,
                cssH / 2,
                cssW * 0.75
              );
              vig.addColorStop(0, 'rgba(15, 23, 42, 0)');
              vig.addColorStop(1, `rgba(239, 68, 68, ${intensity})`);
              ctx.fillStyle = vig;
              ctx.fillRect(0, 0, cssW, cssH);
            }

            ctx.restore(); // End DPR scale
          }
        }

        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
      return () => cancelAnimationFrame(rafId);
    }, [addPopup, spawnParticles]);

    // Pointer / Touch Drag & Tap Directly on Canvas
    const pointerRef = useRef<{
      active: boolean;
      startX: number;
      startY: number;
      moved: boolean;
      pointerId: number;
    }>({ active: false, startX: 0, startY: 0, moved: false, pointerId: -1 });

    const clientXToWorldX = (clientX: number) => {
      const canvas = canvasRef.current;
      const sim = simRef.current;
      if (!canvas || !sim) return 0;
      const rect = canvas.getBoundingClientRect();
      const relX = clientX - rect.left - rect.width / 2;
      return relX / sim.viewScale;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (gameStateRef.current !== 'PLAYING') return;
      const sim = simRef.current;
      if (!sim || sim.ended) return;

      sound.unlock();
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        pointerId: e.pointerId,
      };

      // Update aim target immediately on pointer touch/drag
      const maxAimX = Math.max(185, difficultyRef.current.pedestalWidth * 0.85 + 75);
      const wx = clientXToWorldX(e.clientX);
      sim.pendingTargetX = Math.max(-maxAimX, Math.min(maxAimX, wx));
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const p = pointerRef.current;
      const sim = simRef.current;
      if (!p.active || !sim || gameStateRef.current !== 'PLAYING') return;
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 9) {
        p.moved = true;
      }
      const maxAimX = Math.max(185, difficultyRef.current.pedestalWidth * 0.85 + 75);
      const wx = clientXToWorldX(e.clientX);
      sim.pendingTargetX = Math.max(-maxAimX, Math.min(maxAimX, wx));
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const p = pointerRef.current;
      if (!p.active) return;
      p.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (gameStateRef.current === 'PLAYING') {
        // Release block on tap (or after positioning drag release)
        doDropPending();
      }
    };

    return (
      <div
        ref={containerRef}
        className="relative w-full h-full overflow-hidden rounded-2xl border border-slate-200 bg-[#EBF2FA] shadow-sm"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            pointerRef.current.active = false;
          }}
          className="block w-full h-full touch-game-surface cursor-crosshair"
        />
      </div>
    );
  }
);
