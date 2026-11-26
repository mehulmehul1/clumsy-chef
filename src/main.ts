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
  private readonly canvas2D: HTMLCanvasElement;
  private readonly canvas3D: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly scene3d: SceneManager3D;
  private readonly modeBtn: HTMLButtonElement | null;

  private readonly input = new InputManager();
  private readonly audio = new AudioEngine();
  private readonly juice = new JuiceEngine();
  private readonly services: EngineServices;

  private readonly chefGame: ClumsyChef;
  private readonly pauseOverlay: PauseOverlay;
  private readonly tutorialOverlay: TutorialOverlay;

  private state: AppState = 'GAME';
  private tutorialReturnTarget: 'game' | 'pause' = 'game';
  private renderMode: '2D' | '3D' = '2D';

  private lastTimestamp = 0;
  private rafId = 0;

  constructor(canvas2D: HTMLCanvasElement, canvas3D: HTMLCanvasElement) {
    this.canvas2D = canvas2D;
    this.canvas3D = canvas3D;

    const context = canvas2D.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Unable to initialize 2D canvas context.');
    }
    this.ctx = context;

    this.scene3d = new SceneManager3D(canvas3D);

    this.services = {
      input: this.input,
      audio: this.audio,
      juice: this.juice,
      scene3d: this.scene3d,
      renderMode: this.renderMode,
    };

    this.chefGame = new ClumsyChef(this.services);
    this.pauseOverlay = new PauseOverlay(this.services);
    this.tutorialOverlay = new TutorialOverlay(this.services);

    this.modeBtn = document.getElementById('render-mode-btn') as HTMLButtonElement | null;
    if (this.modeBtn) {
      this.modeBtn.addEventListener('click', () => {
        this.toggleRenderMode();
      });
    }

    this.handleResize = this.handleResize.bind(this);
    this.loop = this.loop.bind(this);
  }

  public toggleRenderMode(): void {
    this.renderMode = this.renderMode === '2D' ? '3D' : '2D';
    this.services.renderMode = this.renderMode;

    if (this.renderMode === '3D') {
      this.canvas2D.style.display = 'none';
      this.canvas3D.style.display = 'block';
      this.input.setCanvas(this.canvas3D);
      this.scene3d.handleResize(window.innerWidth, window.innerHeight);
      if (this.modeBtn) {
        this.modeBtn.innerHTML = '<span>✨ MODE: 3D (F2)</span>';
        this.modeBtn.className =
          'absolute top-4 left-4 z-50 px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-600/90 hover:bg-amber-500 text-white text-xs font-mono font-bold tracking-wider backdrop-blur transition-all flex items-center gap-2 shadow-xl hover:scale-105 cursor-pointer select-none';
      }
    } else {
      this.canvas3D.style.display = 'none';
      this.canvas2D.style.display = 'block';
      this.input.setCanvas(this.canvas2D);
      if (this.modeBtn) {
        this.modeBtn.innerHTML = '<span>🎮 MODE: 2D (F2)</span>';
        this.modeBtn.className =
          'absolute top-4 left-4 z-50 px-4 py-2 rounded-xl border border-emerald-400/40 bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-mono font-bold tracking-wider backdrop-blur transition-all flex items-center gap-2 shadow-xl hover:scale-105 cursor-pointer select-none';
      }
    }
  }

  public start(): void {
    this.input.attach(this.canvas2D, LOGICAL_WIDTH, LOGICAL_HEIGHT, () => {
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
    this.scene3d.destroy();
    this.audio.stopAllLoops();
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

    // Resize 2D Canvas
    this.canvas2D.style.width = `${cssW}px`;
    this.canvas2D.style.height = `${cssH}px`;
    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas2D.width !== pixelW || this.canvas2D.height !== pixelH) {
      this.canvas2D.width = pixelW;
      this.canvas2D.height = pixelH;
    }

    // Resize 3D Canvas
    this.canvas3D.style.width = `${cssW}px`;
    this.canvas3D.style.height = `${cssH}px`;
    this.scene3d.handleResize(viewportW, viewportH);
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

    // F2 key toggles 2D <-> 3D mode instantly!
    if (this.input.system.toggle3D.justPressed) {
      this.toggleRenderMode();
    }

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
    if (this.renderMode === '3D') {
      // 3D Rendering Pass with HUD overlay
      this.chefGame.render(this.ctx);

      const hudCtx = this.scene3d.hudCtx;
      if (this.state !== 'TUTORIAL') {
        this.juice.renderParticles(hudCtx);
        this.juice.renderFloatingTexts(hudCtx);
      }
      this.juice.renderScreenFlash(hudCtx, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      if (this.state === 'TUTORIAL') {
        this.tutorialOverlay.render(hudCtx, CLUMSY_CHEF_META);
        this.juice.renderParticles(hudCtx);
        this.juice.renderFloatingTexts(hudCtx);
      }

      if (this.state === 'PAUSED') {
        this.pauseOverlay.render(hudCtx, CLUMSY_CHEF_META);
      }

      this.scene3d.render();
      return;
    }

    // Native 2D Rendering Pass
    const ctx = this.ctx;
    const scaleX = this.canvas2D.width / LOGICAL_WIDTH;
    const scaleY = this.canvas2D.height / LOGICAL_HEIGHT;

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

const canvas2D = document.getElementById('arcade-canvas');
const canvas3D = document.getElementById('webgl-canvas');
if (canvas2D instanceof HTMLCanvasElement && canvas3D instanceof HTMLCanvasElement) {
  const app = new ClumsyChefApp(canvas2D, canvas3D);
  app.start();
}
