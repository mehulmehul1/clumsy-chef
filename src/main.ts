import './index.css';
import { AudioEngine } from './core/AudioEngine';
import { InputManager } from './core/InputManager';
import { JuiceEngine } from './core/JuiceEngine';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './core/RenderUtils';
import { ClumsyChef } from './games/ClumsyChef';
import { CLUMSY_CHEF_META, type EngineServices } from './games/IGame';
import { SceneManager3D } from './render3d/SceneManager3D';
import { PauseOverlay } from './ui/PauseOverlay';
import { TutorialOverlay } from './ui/TutorialOverlay';

type AppState = 'GAME' | 'PAUSED' | 'TUTORIAL';

const MAX_DT = 0.05;

class ClumsyChefApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly threeCanvas: HTMLCanvasElement | null;
  private readonly scene3d: SceneManager3D | null = null;

  private readonly input = new InputManager();
  private readonly audio = new AudioEngine();
  private readonly juice = new JuiceEngine();
  private readonly services: EngineServices;

  private readonly chefGame: ClumsyChef;
  private readonly pauseOverlay: PauseOverlay;
  private readonly tutorialOverlay: TutorialOverlay;

  private state: AppState = 'GAME';
  private tutorialReturnTarget: 'game' | 'pause' = 'game';

  private lastTimestamp = 0;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, threeCanvas: HTMLCanvasElement | null) {
    this.canvas = canvas;
    this.threeCanvas = threeCanvas;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) {
      throw new Error('Unable to initialize 2D canvas context.');
    }
    this.ctx = context;

    if (threeCanvas) {
      try {
        this.scene3d = new SceneManager3D(threeCanvas);
      } catch (err) {
        console.warn('WebGL / 3D SceneManager initialization failed, falling back to 2D:', err);
      }
    }

    this.services = {
      input: this.input,
      audio: this.audio,
      juice: this.juice,
      scene3d: this.scene3d ?? undefined,
    };

    this.chefGame = new ClumsyChef(this.services);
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

    this.chefGame.init();
    this.state = 'GAME';

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.detach();
    this.chefGame.destroy();
    this.audio.stopAllLoops();
    this.scene3d?.destroy();
  }

  private openTutorial(returnTarget: 'game' | 'pause'): void {
    this.audio.stopAllLoops();
    this.tutorialReturnTarget = returnTarget;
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
    if (this.threeCanvas) {
      this.threeCanvas.style.width = `${cssW}px`;
      this.threeCanvas.style.height = `${cssH}px`;
    }

    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    this.scene3d?.handleResize(viewportW, viewportH);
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

    // Quick Controls / Calibration shortcut (T key)
    if (this.input.system.tutorial.justPressed && this.state === 'GAME') {
      this.openTutorial('game');
      return;
    }

    if (this.state === 'TUTORIAL') {
      this.juice.step(rawDt);
      const result = this.tutorialOverlay.update(rawDt);
      if (result === 'start') {
        this.state = 'GAME';
      } else if (result === 'close') {
        this.state = this.tutorialReturnTarget === 'pause' ? 'PAUSED' : 'GAME';
      }
      return;
    }

    if (this.state === 'PAUSED') {
      const action = this.pauseOverlay.update(rawDt);
      if (action === 'resume') {
        this.state = 'GAME';
      } else if (action === 'tutorial') {
        this.openTutorial('pause');
      } else if (action === 'restart') {
        this.audio.stopAllLoops();
        this.chefGame.restartCurrentLevel();
        this.state = 'GAME';
      } else if (action === 'career_map') {
        this.audio.stopAllLoops();
        this.chefGame.returnToCareerMap();
        this.state = 'GAME';
      }
      return;
    }

    // Active GAME state
    if (this.input.system.pause.justPressed) {
      this.chefGame.onPause();
      this.pauseOverlay.open();
      this.state = 'PAUSED';
      return;
    }

    // Check if ClumsyChef requested opening the Controls/Calibration overlay (from Career Map button)
    if (this.chefGame.consumeTutorialRequest()) {
      this.openTutorial('game');
      return;
    }

    const simDt = this.juice.step(rawDt);
    if (simDt > 0) {
      this.chefGame.update(simDt);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const scaleX = this.canvas.width / LOGICAL_WIDTH;
    const scaleY = this.canvas.height / LOGICAL_HEIGHT;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // Apply camera trauma / zoom transform to active kitchen scene
    this.juice.applyCamera(ctx, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.chefGame.render(ctx);

    // World-space juice particles & floating texts
    if (this.state !== 'TUTORIAL') {
      this.juice.renderParticles(ctx);
      this.juice.renderFloatingTexts(ctx);
    }
    this.juice.restoreCamera(ctx);

    // Screen-space impact flash
    this.juice.renderScreenFlash(ctx, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Split-Controller Warm-Up / Calibration Overlay
    if (this.state === 'TUTORIAL') {
      this.tutorialOverlay.render(ctx, CLUMSY_CHEF_META);
      this.juice.renderParticles(ctx);
      this.juice.renderFloatingTexts(ctx);
    }

    // Pause Overlay (unaffected by camera shake)
    if (this.state === 'PAUSED') {
      this.pauseOverlay.render(ctx, CLUMSY_CHEF_META);
    }

    ctx.restore();
  }
}

const canvasEl = document.getElementById('arcade-canvas');
const threeCanvasEl = document.getElementById('three-canvas');
if (canvasEl instanceof HTMLCanvasElement) {
  const threeEl = threeCanvasEl instanceof HTMLCanvasElement ? threeCanvasEl : null;
  const app = new ClumsyChefApp(canvasEl, threeEl);
  app.start();
}
