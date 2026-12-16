import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { createNemoScene } from './scenes/sceneRuntime';
import type { NemoMascot3DProps } from './types';

const DEFAULT_SIZE = 240;

/**
 * Web renderer for the 3D Nemo companion.
 *
 * Same scene runtime as the native WebView build, but mounted straight onto a
 * DOM canvas with no iframe: pointer drag rotates the character, a short tap
 * pokes it.
 */
export default function NemoMascot3D({
  mood = 'idle',
  size = DEFAULT_SIZE,
  interactive = true,
  onTap,
  accessibilityLabel,
  style,
}: NemoMascot3DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof createNemoScene> | null>(null);
  const onTapRef = useRef<NemoMascot3DProps['onTap']>(undefined);

  useEffect(() => {
    onTapRef.current = onTap;
  }, [onTap]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let controller: ReturnType<typeof createNemoScene> | null = null;
    try {
      controller = createNemoScene(THREE, canvas, { kind: 'nemo', mood, interactive });
    } catch (error) {
      console.warn('[NemoMascot3D] WebGL scene failed to start', error);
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
    sceneRef.current?.setMood(mood);
  }, [mood]);

  useEffect(() => {
    sceneRef.current?.setInteractive(interactive);
  }, [interactive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let pressed = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;

    const handleDown = (event: PointerEvent) => {
      pressed = true;
      startX = event.clientX;
      startY = event.clientY;
      startTime = performance.now();
    };

    const handleUp = (event: PointerEvent) => {
      if (!pressed) return;
      pressed = false;
      const duration = performance.now() - startTime;
      const distance = Math.hypot(event.clientX - startX, event.clientY - startY);
      if (duration < 250 && distance < 6) {
        sceneRef.current?.poke();
        onTapRef.current?.();
      }
    };

    const handleCancel = () => {
      pressed = false;
    };

    canvas.addEventListener('pointerdown', handleDown);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);

    return () => {
      canvas.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, []);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'Nemo, your 3D money companion'}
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
