import type { AudioEngine } from '../core/AudioEngine';
import type { InputManager } from '../core/InputManager';
import type { JuiceEngine } from '../core/JuiceEngine';
import { PALETTE } from '../core/RenderUtils';

export type GameId = 'clumsy-chef';

export interface GameMetadata {
  id: GameId;
  title: string;
  subtitle: string;
  genre: string;
  mode: string;
  p1Role: string;
  p2Role: string;
  p1Controls: string;
  p2Controls: string;
  accentColor: string;
  secondaryColor: string;
}

import type { SceneManager3D } from '../render3d/SceneManager3D';

export interface EngineServices {
  input: InputManager;
  audio: AudioEngine;
  juice: JuiceEngine;
  scene3d?: SceneManager3D;
  renderMode?: '2D' | '3D';
}

export interface IGame {
  readonly meta: GameMetadata;
  init(): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  destroy(): void;
  onPause?(): void;
  restartCurrentLevel?(): void;
  returnToCareerMap?(): void;
}

export const CLUMSY_CHEF_META: GameMetadata = {
  id: 'clumsy-chef',
  title: 'TWO HANDS, ONE CLUMSY CHEF',
  subtitle: 'Co-Op Split-Controller Bistro',
  genre: 'Co-Op Physics Bistro',
  mode: '2P Shared Gamepad',
  p1Role: 'Left Hand · Prep, Chop, Spread & Toss',
  p2Role: 'Right Hand · Grill, Stack, Pour & Serve',
  p1Controls: 'L-Stick Move · Hold L2 Grab · L1 Chop / Throw / Slap',
  p2Controls: 'R-Stick Move · Hold R2 Grab · R1 Flip / Bell / Throw',
  accentColor: PALETTE.gold,
  secondaryColor: PALETTE.emerald,
};

export const GAME_CATALOG: readonly GameMetadata[] = [CLUMSY_CHEF_META];
