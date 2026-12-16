import type { ViewStyle } from 'react-native';

/** The six live states described in docs/UI_UX_DESIGN.md. */
export type NemoMood = 'idle' | 'happy' | 'thinking' | 'talking' | 'celebrating' | 'alert';

export interface NemoMascot3DProps {
  mood?: NemoMood;
  /** Rendered square size in px. */
  size?: number;
  /** Enables pointer/touch drag-to-rotate and tap-to-bounce. */
  interactive?: boolean;
  /** Fired on tap or click. */
  onTap?: () => void;
  /** Optional caption announced to assistive tech. */
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export interface SavingsOrb3DProps {
  /** 0..1 fill level. Values outside the range are clamped. */
  progress: number;
  size?: number;
  interactive?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export interface PaycheckRing3DProps {
  /** Raw dollar amounts; the scene normalizes them into three arcs. */
  essentials: number;
  savings: number;
  spending: number;
  size?: number;
  interactive?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export interface OrbSceneOptions {
  kind: 'orb';
  progress: number;
}

export interface RingSceneOptions {
  kind: 'ring';
  essentials: number;
  savings: number;
  spending: number;
}

export interface NemoSceneOptions {
  kind: 'nemo';
  mood: NemoMood;
}

export type SceneOptions = NemoSceneOptions | OrbSceneOptions | RingSceneOptions;

/** Messages exchanged between the native WebView scene and React Native. */
export type SceneInboundMessage =
  | { type: 'ready' }
  | { type: 'tap' }
  | { type: 'rotate'; x: number; y: number };

export type SceneOutboundMessage =
  | { type: 'setMood'; mood: NemoMood }
  | { type: 'setProgress'; progress: number }
  | { type: 'setAllocation'; essentials: number; savings: number; spending: number }
  | { type: 'setInteractive'; interactive: boolean };

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Maps a month's surplus/shortfall to the companion's emotional state. */
export function moodForBalance(available: number, income: number): NemoMood {
  if (!Number.isFinite(available) || !Number.isFinite(income)) return 'idle';
  if (available < 0) return 'alert';
  if (income <= 0) return 'idle';
  const share = available / income;
  if (share >= 0.25) return 'celebrating';
  if (share >= 0.1) return 'happy';
  return 'idle';
}
