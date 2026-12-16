import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { createRingScene } from './scenes/sceneRuntime';
import type { PaycheckRing3DProps } from './types';

const DEFAULT_SIZE = 220;

function sanitize(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Web renderer for the paycheck allocation ring: three glowing torus arcs for
 * essentials, savings and spending around a glass core.
 */
export default function PaycheckRing3D({
  essentials,
  savings,
  spending,
  size = DEFAULT_SIZE,
  interactive = true,
  accessibilityLabel,
  style,
}: PaycheckRing3DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof createRingScene> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let controller: ReturnType<typeof createRingScene> | null = null;
    try {
      controller = createRingScene(THREE, canvas, {
        kind: 'ring',
        essentials: sanitize(essentials),
        savings: sanitize(savings),
        spending: sanitize(spending),
      });
    } catch (error) {
      console.warn('[PaycheckRing3D] WebGL scene failed to start', error);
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
    sceneRef.current?.setAllocation(sanitize(essentials), sanitize(savings), sanitize(spending));
  }, [essentials, savings, spending]);

  useEffect(() => {
    sceneRef.current?.setInteractive(interactive);
  }, [interactive]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'Paycheck allocation ring'}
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
