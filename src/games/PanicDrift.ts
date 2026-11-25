import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  drawAdditiveGlow,
  drawOutlinedText,
  drawRoundedRect,
  withGlow,
} from '../core/RenderUtils';
import { GAME_CATALOG, type EngineServices, type IGame } from './IGame';

interface LaserBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface Drone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  spin: number;
  color: string;
}

interface TireMark {
  x: number;
  y: number;
  alpha: number;
  color: string;
}

export class PanicDrift implements IGame {
  public readonly meta = GAME_CATALOG[0];

  private readonly services: EngineServices;
  private elapsed = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;

  // Vehicle (P1 controls body, P2 controls rooftop turret)
  private carX = LOGICAL_WIDTH * 0.5;
  private carY = LOGICAL_HEIGHT * 0.54;
  private carVx = 0;
  private carVy = 0;
  private carAngle = -Math.PI / 2;
  private boostEnergy = 1;
  private turretAngle = 0;
  private fireCooldown = 0;
  private empCooldown = 0;
  private driftCooldown = 0;

  private readonly bolts: LaserBolt[] = [];
  private readonly drones: Drone[] = [];
  private readonly tireMarks: TireMark[] = [];
  private spawnTimer = 0.8;

  constructor(services: EngineServices) {
    this.services = services;
  }

  public init(): void {
    this.elapsed = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.carX = LOGICAL_WIDTH * 0.5;
    this.carY = LOGICAL_HEIGHT * 0.54;
    this.carVx = 0;
    this.carVy = 0;
    this.carAngle = -Math.PI / 2;
    this.boostEnergy = 1;
    this.turretAngle = 0;
    this.fireCooldown = 0;
    this.empCooldown = 0;
    this.driftCooldown = 0;
    this.bolts.length = 0;
    this.drones.length = 0;
    this.tireMarks.length = 0;
    this.spawnTimer = 0.5;

    this.services.juice.reset();
    this.services.audio.play('countdown', 1.6);
    this.services.juice.spawnText('DRIVE & BLAST!', LOGICAL_WIDTH * 0.5, 420, PALETTE.p1, 62, 1.1);
  }

  public destroy(): void {
    this.bolts.length = 0;
    this.drones.length = 0;
    this.tireMarks.length = 0;
  }

  public update(dt: number): void {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // --- P1: Pilot Steering, Boost (L2), Drift Snap (L1) ---
    const moveMag = Math.hypot(input.p1.moveX, input.p1.moveY);
    const boosting = input.p1.primary.pressed && this.boostEnergy > 0.08;
    const drifting = input.p1.secondary.pressed;

    if (boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * 0.55);
      if (input.p1.primary.justPressed) {
        audio.play('dash', 1.05);
        juice.addTrauma(0.18);
        input.rumble(0.35, 90);
      }
    } else {
      this.boostEnergy = Math.min(1, this.boostEnergy + dt * 0.34);
    }

    if (input.p1.secondary.justPressed && this.driftCooldown <= 0) {
      this.driftCooldown = 0.45;
      audio.play('dash', 0.8);
      juice.spawnSmoke(this.carX, this.carY, 'rgba(0, 229, 255, 0.35)', 6);
    }
    this.driftCooldown = Math.max(0, this.driftCooldown - dt);

    const accel = (boosting ? 1580 : 1020) * (drifting ? 1.15 : 1);
    if (moveMag > 0.05) {
      this.carVx += input.p1.moveX * accel * dt;
      this.carVy += input.p1.moveY * accel * dt;
      const targetAngle = Math.atan2(input.p1.moveY, input.p1.moveX);
      let diff = targetAngle - this.carAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.carAngle += diff * Math.min(1, dt * (drifting ? 15 : 9));
    }

    const drag = drifting ? 0.965 : 0.93;
    const dragStep = Math.pow(drag, dt * 60);
    this.carVx *= dragStep;
    this.carVy *= dragStep;

    this.carX += this.carVx * dt;
    this.carY += this.carVy * dt;

    // Arena walls bounce
    const padX = 95;
    const padTop = 145;
    const padBottom = 85;
    if (this.carX < padX) {
      this.carX = padX;
      this.carVx = Math.abs(this.carVx) * 0.65;
      audio.play('hitLight', 0.85);
    } else if (this.carX > LOGICAL_WIDTH - padX) {
      this.carX = LOGICAL_WIDTH - padX;
      this.carVx = -Math.abs(this.carVx) * 0.65;
      audio.play('hitLight', 0.85);
    }
    if (this.carY < padTop) {
      this.carY = padTop;
      this.carVy = Math.abs(this.carVy) * 0.65;
      audio.play('hitLight', 0.85);
    } else if (this.carY > LOGICAL_HEIGHT - padBottom) {
      this.carY = LOGICAL_HEIGHT - padBottom;
      this.carVy = -Math.abs(this.carVy) * 0.65;
      audio.play('hitLight', 0.85);
    }

    const carSpeed = Math.hypot(this.carVx, this.carVy);
    if (carSpeed > 180) {
      this.tireMarks.push({
        x: this.carX - Math.cos(this.carAngle) * 28,
        y: this.carY - Math.sin(this.carAngle) * 28,
        alpha: boosting ? 0.85 : 0.45,
        color: boosting ? PALETTE.gold : PALETTE.p1,
      });
      if (this.tireMarks.length > 90) this.tireMarks.shift();
      if (boosting && Math.random() < 0.65) {
        juice.spawnEmbers(
          this.carX - Math.cos(this.carAngle) * 34,
          this.carY - Math.sin(this.carAngle) * 34,
          PALETTE.p1,
          1
        );
      }
    }

    for (let i = this.tireMarks.length - 1; i >= 0; i--) {
      this.tireMarks[i].alpha -= dt * 0.9;
      if (this.tireMarks[i].alpha <= 0) this.tireMarks.splice(i, 1);
    }

    // --- P2: Gunner Aim, Plasma Cannon (R2), EMP Pulse (R1) ---
    const aimMag = Math.hypot(input.p2.moveX, input.p2.moveY);
    if (aimMag > 0.12) {
      this.turretAngle = Math.atan2(input.p2.moveY, input.p2.moveX);
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (input.p2.primary.pressed && this.fireCooldown <= 0) {
      this.fireCooldown = 0.125;
      const muzzleX = this.carX + Math.cos(this.turretAngle) * 44;
      const muzzleY = this.carY + Math.sin(this.turretAngle) * 44;
      const speed = 1320;
      this.bolts.push({
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(this.turretAngle) * speed + this.carVx * 0.2,
        vy: Math.sin(this.turretAngle) * speed + this.carVy * 0.2,
        life: 1.2,
      });
      audio.play('laser', 1 + Math.min(0.25, this.combo * 0.025));
      juice.spawnSparks(muzzleX, muzzleY, PALETTE.p2, 4, this.turretAngle, 0.7);
      juice.addTrauma(0.06);
    }

    this.empCooldown = Math.max(0, this.empCooldown - dt);
    if (input.p2.secondary.justPressed && this.empCooldown <= 0) {
      this.empCooldown = 2.2;
      audio.play('dash', 1.35);
      juice.spawnRing(this.carX, this.carY, PALETTE.p2, 290, 0.42, 10);
      juice.addTrauma(0.28);
      input.rumble(0.5, 130);
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        const dist = Math.hypot(d.x - this.carX, d.y - this.carY);
        if (dist < 290) {
          const ang = Math.atan2(d.y - this.carY, d.x - this.carX);
          d.vx += Math.cos(ang) * 720;
          d.vy += Math.sin(ang) * 720;
          d.hp -= 1;
          if (d.hp <= 0) {
            this.destroyDrone(i, 'EMP ZAP!');
          }
        }
      }
    }

    // Taunts
    if (input.p1.taunt.justPressed) {
      audio.play('airhorn', 1.05);
      juice.spawnText('DRIFT KING!', this.carX, this.carY - 62, PALETTE.p1, 38, 0.85);
      juice.spawnConfetti(this.carX, this.carY - 30, 12);
    }
    if (input.p2.taunt.justPressed) {
      audio.play('coin', 1.1);
      juice.spawnText('LOCKED ON!', this.carX, this.carY - 62, PALETTE.p2, 38, 0.85);
      juice.spawnConfetti(this.carX, this.carY - 30, 12);
    }

    // --- Bolts update ---
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (
        b.life <= 0 ||
        b.x < -40 ||
        b.x > LOGICAL_WIDTH + 40 ||
        b.y < -40 ||
        b.y > LOGICAL_HEIGHT + 40
      ) {
        this.bolts.splice(i, 1);
      }
    }

    // --- Drone spawning & AI ---
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.drones.length < 12) {
      this.spawnTimer = Math.max(0.55, 1.35 - this.elapsed * 0.015);
      const edge = Math.floor(Math.random() * 4);
      let sx = 0;
      let sy = 0;
      if (edge === 0) {
        sx = Math.random() * LOGICAL_WIDTH;
        sy = 120;
      } else if (edge === 1) {
        sx = LOGICAL_WIDTH + 30;
        sy = 150 + Math.random() * (LOGICAL_HEIGHT - 220);
      } else if (edge === 2) {
        sx = Math.random() * LOGICAL_WIDTH;
        sy = LOGICAL_HEIGHT + 30;
      } else {
        sx = -30;
        sy = 150 + Math.random() * (LOGICAL_HEIGHT - 220);
      }
      this.drones.push({
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        radius: 26 + Math.random() * 8,
        hp: 2,
        spin: Math.random() * Math.PI * 2,
        color: Math.random() > 0.5 ? '#A855F7' : '#FF6B4A',
      });
    }

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      const ang = Math.atan2(this.carY - d.y, this.carX - d.x);
      d.vx += Math.cos(ang) * 320 * dt;
      d.vy += Math.sin(ang) * 320 * dt;
      d.vx *= Math.pow(0.96, dt * 60);
      d.vy *= Math.pow(0.96, dt * 60);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.spin += dt * 3.4;

      // Bolt collision
      let destroyed = false;
      for (let j = this.bolts.length - 1; j >= 0; j--) {
        const b = this.bolts[j];
        if (Math.hypot(b.x - d.x, b.y - d.y) < d.radius + 12) {
          this.bolts.splice(j, 1);
          d.hp -= 1;
          juice.spawnSparks(b.x, b.y, PALETTE.gold, 8);
          if (d.hp <= 0) {
            this.destroyDrone(i, carSpeed > 420 ? 'DRIFT KILL!' : undefined);
            destroyed = true;
            break;
          } else {
            audio.play('hitLight', 1.2);
          }
        }
      }
      if (destroyed) continue;

      // Car collision
      const distCar = Math.hypot(d.x - this.carX, d.y - this.carY);
      if (distCar < d.radius + 36) {
        const pushAng = Math.atan2(this.carY - d.y, this.carX - d.x);
        this.carVx += Math.cos(pushAng) * 440;
        this.carVy += Math.sin(pushAng) * 440;
        audio.play('hitHeavy', 0.9);
        juice.addTrauma(0.45);
        juice.hitStop(0.045);
        juice.flash(PALETTE.p2, 0.22, 4.5);
        input.rumble(0.7, 140);
        this.combo = 1;
        this.destroyDrone(i, 'CRASH!');
      }
    }
  }

  private destroyDrone(index: number, label?: string): void {
    const { audio, juice, input } = this.services;
    const d = this.drones[index];
    this.drones.splice(index, 1);

    const pts = 100 * this.combo;
    this.score += pts;
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 3.2;

    audio.play('explosion', 1.05);
    juice.spawnBurst(d.x, d.y, d.color, 18, 120, 480);
    juice.spawnRing(d.x, d.y, PALETTE.gold, 110, 0.34, 6);
    juice.addTrauma(0.24);
    juice.hitStop(0.025);
    input.rumble(0.38, 80);

    const shout = label ?? (this.combo >= 4 ? `${this.combo}x CLUTCH!` : `+${pts}`);
    juice.spawnText(shout, d.x, d.y - 18, label ? PALETTE.gold : '#FFFFFF', label ? 40 : 32, 0.8);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Deep synthwave arena floor
    const bg = ctx.createRadialGradient(960, 540, 80, 960, 540, 1150);
    bg.addColorStop(0, '#14173B');
    bg.addColorStop(1, '#070818');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle moving grid lines
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.08)';
    ctx.lineWidth = 1.5;
    const gridSize = 84;
    const offsetY = (this.elapsed * 140) % gridSize;
    for (let x = 0; x <= LOGICAL_WIDTH; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 110);
      ctx.lineTo(x, LOGICAL_HEIGHT - 40);
      ctx.stroke();
    }
    for (let y = 110 + offsetY; y <= LOGICAL_HEIGHT - 40; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(50, y);
      ctx.lineTo(LOGICAL_WIDTH - 50, y);
      ctx.stroke();
    }
    ctx.restore();

    // Arena neon boundary
    drawRoundedRect(
      ctx,
      54,
      112,
      LOGICAL_WIDTH - 108,
      LOGICAL_HEIGHT - 154,
      26,
      undefined,
      'rgba(0, 229, 255, 0.34)',
      3
    );

    // Drift tire trails
    for (let i = 0; i < this.tireMarks.length; i++) {
      const m = this.tireMarks[i];
      ctx.save();
      ctx.globalAlpha = m.alpha * 0.55;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Laser bolts
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      const ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      withGlow(ctx, PALETTE.p2, 16, () => {
        ctx.fillStyle = PALETTE.p2;
        drawRoundedRect(ctx, -20, -4.5, 40, 9, 4, PALETTE.p2);
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-12, -2, 24, 4);
      ctx.restore();
    }

    // Synth drones
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.spin);
      drawAdditiveGlow(ctx, 0, 0, d.radius * 1.9, d.color, 0.25);
      ctx.fillStyle = '#141736';
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const r = k % 2 === 0 ? d.radius : d.radius * 0.68;
        if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Twin-Seat Synthwave Interceptor Car
    drawAdditiveGlow(ctx, this.carX, this.carY, 85, PALETTE.p1, 0.28);
    ctx.save();
    ctx.translate(this.carX, this.carY);
    ctx.rotate(this.carAngle);

    // Body shell (P1 Cyan)
    withGlow(ctx, PALETTE.p1, 18, () => {
      drawRoundedRect(ctx, -44, -26, 88, 52, 14, '#0E1A36', PALETTE.p1, 3.5);
    });
    // Windshield
    drawRoundedRect(ctx, 8, -18, 22, 36, 8, 'rgba(0, 229, 255, 0.35)');
    // Headlights
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(38, -20, 6, 11);
    ctx.fillRect(38, 9, 6, 11);
    // Boost thrusters
    if (this.services.input.p1.primary.pressed && this.boostEnergy > 0.08) {
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(-44, -14);
      ctx.lineTo(-68 - Math.random() * 18, -7);
      ctx.lineTo(-44, 0);
      ctx.moveTo(-44, 0);
      ctx.lineTo(-68 - Math.random() * 18, 7);
      ctx.lineTo(-44, 14);
      ctx.fill();
    }
    ctx.restore();

    // Rooftop Turret (P2 Coral)
    ctx.save();
    ctx.translate(this.carX, this.carY);
    ctx.rotate(this.turretAngle);
    withGlow(ctx, PALETTE.p2, 14, () => {
      drawRoundedRect(ctx, 6, -6, 38, 12, 5, PALETTE.p2);
    });
    ctx.fillStyle = '#1E1338';
    ctx.strokeStyle = PALETTE.p2;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle laser sightline
    ctx.strokeStyle = 'rgba(255, 46, 126, 0.32)';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.lineTo(185, 0);
    ctx.stroke();
    ctx.restore();

    // Top HUD bar
    this.renderHUD(ctx);
  }

  private renderHUD(ctx: CanvasRenderingContext2D): void {
    drawRoundedRect(ctx, 54, 24, LOGICAL_WIDTH - 108, 68, 16, 'rgba(11, 14, 34, 0.85)', 'rgba(255,255,255,0.1)', 1.5);

    drawOutlinedText(ctx, 'PANIC DRIFT', 100, 58, {
      font: '900 28px "Outfit", sans-serif',
      fill: '#FFFFFF',
      align: 'left',
    });

    // Score + Combo
    drawOutlinedText(ctx, `SCORE ${String(this.score).padStart(6, '0')}`, 960, 58, {
      font: '700 30px "JetBrains Mono", monospace',
      fill: PALETTE.gold,
      align: 'center',
    });

    if (this.combo > 1) {
      drawOutlinedText(ctx, `${this.combo}x COMBO`, 1190, 58, {
        font: '800 22px "Outfit", sans-serif',
        fill: PALETTE.p2,
        align: 'left',
      });
    }

    // Boost bar (P1)
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('P1 BOOST', 340, 58);
    drawRoundedRect(ctx, 430, 49, 140, 18, 9, 'rgba(255,255,255,0.1)');
    drawRoundedRect(ctx, 430, 49, 140 * this.boostEnergy, 18, 9, PALETTE.p1);

    // Pause cue
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('START / ESC  Pause', LOGICAL_WIDTH - 88, 58);
  }
}
