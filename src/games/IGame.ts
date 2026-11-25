import type { AudioEngine } from '../core/AudioEngine';
import type { InputManager } from '../core/InputManager';
import type { JuiceEngine } from '../core/JuiceEngine';
import { PALETTE } from '../core/RenderUtils';

export type GameId = 'panic-drift' | 'chaos-arena' | 'clumsy-chef';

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

export interface EngineServices {
  input: InputManager;
  audio: AudioEngine;
  juice: JuiceEngine;
}

export interface IGame {
  readonly meta: GameMetadata;
  init(): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  destroy(): void;
}

export const GAME_CATALOG: readonly GameMetadata[] = [
  {
    id: 'panic-drift',
    title: 'PANIC DRIFT',
    subtitle: 'Pilot & Gunner',
    genre: 'Co-op Synthwave Action',
    mode: '2P Co-op',
    p1Role: 'Pilot · Steer & Boost',
    p2Role: 'Gunner · Aim & Blast',
    p1Controls: 'L-Stick Steer · L2 Boost · L1 Drift',
    p2Controls: 'R-Stick Aim · R2 Fire · R1 EMP',
    accentColor: PALETTE.p1,
    secondaryColor: PALETTE.p2,
  },
  {
    id: 'chaos-arena',
    title: 'CHAOS ARENA',
    subtitle: 'Elbow-to-Elbow Duel',
    genre: '1v1 Neon Bumper Duel',
    mode: '1v1 Best of 7',
    p1Role: 'Cyan Striker · Dash & Blast',
    p2Role: 'Coral Striker · Dash & Blast',
    p1Controls: 'L-Stick Move · L2 Power Dash · L1 Blaster · D-Up Taunt',
    p2Controls: 'R-Stick Move · R2 Power Dash · R1 Blaster · A Taunt',
    accentColor: PALETTE.p2,
    secondaryColor: PALETTE.gold,
  },
  {
    id: 'clumsy-chef',
    title: 'CLUMSY CHEF',
    subtitle: 'Two Hands, One Kitchen',
    genre: 'Co-op Physics Bistro',
    mode: '2P Co-op',
    p1Role: 'Left Hand · Prep, Chop & Pass',
    p2Role: 'Right Hand · Grill, Serve & Spray',
    p1Controls: 'L-Stick Arm · Hold L2 Grab · L1 Chop/Slap/Throw',
    p2Controls: 'R-Stick Arm · Hold R2 Grab · R1 Flip/Slap/Throw',
    accentColor: PALETTE.gold,
    secondaryColor: PALETTE.emerald,
  },
];
