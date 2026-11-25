import './index.css';
import { AudioEngine } from './core/AudioEngine';
import { InputManager } from './core/InputManager';
import { JuiceEngine } from './core/JuiceEngine';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './core/RenderUtils';
import { ChaosArena } from './games/ChaosArena';
import { ClumsyChef } from './games/ClumsyChef';
import { GAME_CATALOG, type EngineServices, type GameId, type IGame } from './games/IGame';
import { PanicDrift } from './games/PanicDrift';
import { ArcadeHub } from './ui/ArcadeHub';
import { PauseOverlay } from './ui/PauseOverlay';
import { TutorialOverlay } from './ui/TutorialOverlay';

type AppState = 'HUB' | 'TUTORIAL' | 'GAME' | 'PAUSED';

const MAX_DT = 0.05;

class OnePadPartyApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly input = new InputManager();
  private readonly audio = new AudioEngine();
  private readonly juice = new JuiceEngine();
  private readonly services: EngineServices;

  private readonly hub: ArcadeHub;
  private readonly pauseOverlay: PauseOverlay;
  private readonly tutorialOverlay: TutorialOverlay;
  private readonly gameFactories: Record<GameId, () => IGame>;

  private state: AppState = 'HUB';
  private activeGame: IGame | null = null;
  private activeGameId: GameId | null = null;

  // Tutorial routing: automatically runs once before first launch so both players warm up!
  private tutorialCompletedOnce = false;
  private tutorialReturnTarget: 'hub' | 'pause' | 'launch' = 'launch';
  private pendingTutorialGameId: GameId | null = null;

  // Smooth fade transition between Hub and Games
  private transitionAlpha = 0;
  private transitionPhase: 'none' | 'out' | 'in' = 'none';
  private pendingTransitionAction: (() => void) | null = null;

  private lastTimestamp = 0;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Unable to initialize 2D canvas context.');
    }
    this.ctx = context;

    this.services = {
      input: this.input,
      audio: this.audio,
      juice: this.juice,
    };

    this.gameFactories = {
      'panic-drift': () => new PanicDrift(this.services),
      'chaos-arena': () => new ChaosArena(this.services),
      'clumsy-chef': () => new ClumsyChef(this.services),
    };

    this.hub = new ArcadeHub(
      this.services,
      (gameId) => {
        if (!this.tutorialCompletedOnce) {
          this.openTutorial('launch', gameId);
        } else {
          this.startTransition(() => this.enterGame(gameId));
        }
      },
      (gameId) => {
        this.openTutorial('hub', gameId);
      }
    );
    this.pauseOverlay = new PauseOverlay(this.services);
    this.tutorialOverlay = new TutorialOverlay(this.services);

    this.handleResize = this.handleResize.bind(this);
    this.loop = this.loop.bind(this);
  }

  public start(): void {
    this.input.attach(this.canvas, LOGICAL_WIDTH, LOGICAL_HEIGHT, () => {
      this.audio.unlock();
    });

    window.addEventListener('resize', this.handleResize);
    this.handleResize();

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.detach();
    this.activeGame?.destroy();
    this.audio.stopChargeHum();
  }

  private openTutorial(target: 'hub' | 'pause' | 'launch', gameId: GameId | null): void {
    this.tutorialReturnTarget = target;
    this.pendingTutorialGameId = gameId;
    this.tutorialOverlay.open();
    this.state = 'TUTORIAL';
  }

  private handleResize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const targetAspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const viewportAspect = viewportW / Math.max(1, viewportH);

    let cssW: number;
    let cssH: number;
    if (viewportAspect > targetAspect) {
      cssH = viewportH;
      cssW = Math.round(viewportH * targetAspect);
    } else {
      cssW = viewportW;
      cssH = Math.round(viewportW / targetAspect);
    }

    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
  }

  private startTransition(action: () => void): void {
    this.transitionPhase = 'out';
    this.pendingTransitionAction = action;
  }

  private enterGame(gameId: GameId): void {
    this.activeGame?.destroy();
    this.activeGameId = gameId;
    this.activeGame = this.gameFactories[gameId]();
    this.activeGame.init();
    this.state = 'GAME';
  }

  private returnToHub(): void {
    this.activeGame?.destroy();
    this.activeGame = null;
    this.activeGameId = null;
    this.juice.reset();
    this.hub.onEnter();
    this.state = 'HUB';
  }

  private loop(now: number): void {
    const rawDt = Math.min(MAX_DT, Math.max(0, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    this.update(rawDt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  }

  private update(rawDt: number): void {
    this.input.update(rawDt);

    // Global Mute shortcut (M key)
    if (this.input.system.mute.justPressed) {
      this.audio.toggleMute();
    }

    // Handle smooth screen transition
    if (this.transitionPhase === 'out') {
      this.transitionAlpha = Math.min(1, this.transitionAlpha + rawDt * 4.2);
      if (this.transitionAlpha >= 1) {
        const action = this.pendingTransitionAction;
        this.pendingTransitionAction = null;
        action?.();
        this.transitionPhase = 'in';
      }
    } else if (this.transitionPhase === 'in') {
      this.transitionAlpha = Math.max(0, this.transitionAlpha - rawDt * 3.6);
      if (this.transitionAlpha <= 0) {
        this.transitionPhase = 'none';
      }
    }

    if (this.state === 'HUB') {
      const simDt = this.juice.step(rawDt);
      if (this.transitionPhase !== 'out') {
        this.hub.update(simDt > 0 ? simDt : rawDt);
      }
    } else if (this.state === 'TUTORIAL') {
      this.juice.step(rawDt);
      const result = this.tutorialOverlay.update(rawDt);
      if (result === 'start') {
        this.tutorialCompletedOnce = true;
        if (this.tutorialReturnTarget === 'pause') {
          this.state = 'GAME';
        } else {
          const targetId = this.pendingTutorialGameId ?? this.hub.getSelectedGameId();
          this.startTransition(() => this.enterGame(targetId));
        }
      } else if (result === 'close') {
        if (this.tutorialReturnTarget === 'pause') {
          this.state = 'PAUSED';
        } else {
          this.hub.onEnter();
          this.state = 'HUB';
        }
      }
    } else if (this.state === 'GAME' && this.activeGame) {
      if (this.input.system.pause.justPressed && this.transitionPhase === 'none') {
        this.state = 'PAUSED';
        this.pauseOverlay.open();
        return;
      }

      const simDt = this.juice.step(rawDt);
      if (simDt > 0) {
        this.activeGame.update(simDt);
      }
    } else if (this.state === 'PAUSED' && this.activeGame) {
      const action = this.pauseOverlay.update(rawDt);
      if (action === 'resume') {
        this.state = 'GAME';
      } else if (action === 'tutorial') {
        this.openTutorial('pause', this.activeGameId);
      } else if (action === 'restart' && this.activeGameId) {
        const id = this.activeGameId;
        this.startTransition(() => this.enterGame(id));
      } else if (action === 'hub') {
        this.startTransition(() => this.returnToHub());
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const scaleX = this.canvas.width / LOGICAL_WIDTH;
    const scaleY = this.canvas.height / LOGICAL_HEIGHT;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // Apply camera trauma / zoom transform to active scene
    this.juice.applyCamera(ctx, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (this.state === 'HUB' || (this.state === 'TUTORIAL' && this.tutorialReturnTarget !== 'pause')) {
      this.hub.render(ctx);
    } else if (this.activeGame) {
      this.activeGame.render(ctx);
    }

    // World-space juice particles & floating texts
    if (this.state !== 'TUTORIAL') {
      this.juice.renderParticles(ctx);
      this.juice.renderFloatingTexts(ctx);
    }
    this.juice.restoreCamera(ctx);

    // Screen-space impact flash
    this.juice.renderScreenFlash(ctx, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Tutorial Overlay
    if (this.state === 'TUTORIAL') {
      const meta =
        GAME_CATALOG.find((g) => g.id === this.pendingTutorialGameId) ??
        this.activeGame?.meta ??
        null;
      this.tutorialOverlay.render(ctx, meta);
      this.juice.renderParticles(ctx);
      this.juice.renderFloatingTexts(ctx);
    }

    // Pause overlay (unaffected by camera shake)
    if (this.state === 'PAUSED' && this.activeGame) {
      this.pauseOverlay.render(ctx, this.activeGame.meta);
    }

    // Smooth dark curtain transition
    if (this.transitionAlpha > 0.005) {
      ctx.fillStyle = `rgba(5, 6, 17, ${this.transitionAlpha})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    ctx.restore();
  }
}

const canvasEl = document.getElementById('arcade-canvas');
if (canvasEl instanceof HTMLCanvasElement) {
  const app = new OnePadPartyApp(canvasEl);
  app.start();
}
