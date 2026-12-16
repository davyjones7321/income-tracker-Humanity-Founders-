import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { createOrbScene } from './scenes/sceneRuntime';
import { clampProgress } from './types';
import type { SavingsOrb3DProps } from './types';

const DEFAULT_SIZE = 200;

/**
 * Web renderer for the 3D savings orb: a glass sphere whose glowing liquid
 * rises to the saved percentage.
 */
export default function SavingsOrb3D({
  progress,
  size = DEFAULT_SIZE,
  interactive = true,
  accessibilityLabel,
  style,
}: SavingsOrb3DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof createOrbScene> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let controller: ReturnType<typeof createOrbScene> | null = null;
    try {
      controller = createOrbScene(THREE, canvas, { kind: 'orb', progress: clampProgress(progress) });
    } catch (error) {
      console.warn('[SavingsOrb3D] WebGL scene failed to start', error);
      return;
    }

    sceneRef.current = controller;
    controller.resize();

    const host = wrapRef.current ?? canvas;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        controller?.resize();
      });
      observer.observe(host);
    }

    const handleWindowResize = () => {
      controller?.resize();
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
      controller?.dispose();
      sceneRef.current = null;
    };
    // The scene is created once; prop changes are pushed through the effects below.
  }, []);

  useEffect(() => {
    sceneRef.current?.setProgress(clampProgress(progress));
  }, [progress]);

  useEffect(() => {
    sceneRef.current?.setInteractive(interactive);
  }, [interactive]);

  const percent = Math.round(clampProgress(progress) * 100);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? `Savings orb, ${percent} percent of goal`}
      style={[{ width: size, height: size, backgroundColor: 'transparent' }, style]}
    >
      <div ref={wrapRef} style={{ width: '100%', height: '100%', position: 'relative' }}>
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            touchAction: 'none',
            cursor: interactive ? 'grab' : 'default',
          }}
        />
      </div>
    </View>
  );
}
