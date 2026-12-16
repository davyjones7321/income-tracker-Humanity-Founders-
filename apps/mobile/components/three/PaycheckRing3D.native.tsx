import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ComponentType, Ref } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview';

import { buildSceneHtml } from './scenes/html';
import { SCENE_BUNDLE_JS } from './scenes/sceneBundle.generated';
import type { PaycheckRing3DProps } from './types';

const DEFAULT_SIZE = 220;

type SceneMessage = { type?: string; message?: string };

/**
 * `react-native-webview` declares `class WebView<P = undefined>`, so under
 * `strictNullChecks` the default type argument collapses its props to `never`
 * and plain JSX rejects every prop. Re-typing it restores the published props
 * plus the imperative `injectJavaScript` handle. Runtime is untouched.
 */
type SceneWebViewHandle = { injectJavaScript: (script: string) => void };
const SceneWebView = WebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<SceneWebViewHandle | null> }
>;

function sanitize(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Native renderer for the paycheck allocation ring. Shares `sceneRuntime.js`
 * with the web build; new allocations are injected into the live scene.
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
  const webRef = useRef<SceneWebViewHandle | null>(null);
  const readyRef = useRef(false);
  const errorRef = useRef<string | null>(null);

  const essentialsValue = sanitize(essentials);
  const savingsValue = sanitize(savings);
  const spendingValue = sanitize(spending);

  const html = useMemo(
    () =>
      buildSceneHtml(SCENE_BUNDLE_JS, {
        kind: 'ring',
        essentials: sanitize(essentials),
        savings: sanitize(savings),
        spending: sanitize(spending),
      }),
    [],
  );

  const syncAll = useCallback(() => {
    const target = webRef.current;
    if (!target || !readyRef.current) return;
    target.injectJavaScript(
      `window.__nemoSetAllocation && window.__nemoSetAllocation(${essentialsValue},${savingsValue},${spendingValue});window.__nemoSetInteractive && window.__nemoSetInteractive(${
        interactive ? 'true' : 'false'
      });true;`,
    );
  }, [essentialsValue, savingsValue, spendingValue, interactive]);

  const syncRef = useRef(syncAll);
  useEffect(() => {
    syncRef.current = syncAll;
  }, [syncAll]);

  useEffect(() => {
    syncAll();
  }, [syncAll]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    let payload: SceneMessage | null = null;
    try {
      payload = JSON.parse(event.nativeEvent.data) as SceneMessage;
    } catch {
      return;
    }
    if (!payload || typeof payload.type !== 'string') return;

    if (payload.type === 'ready') {
      readyRef.current = true;
      syncRef.current();
      return;
    }
    if (payload.type === 'error') {
      errorRef.current = payload.message ?? 'Unknown scene error';
    }
  }, []);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'Paycheck allocation ring'}
      style={[{ width: size, height: size, backgroundColor: 'transparent' }, style]}
    >
      <SceneWebView
        ref={webRef}
        source={{ html }}
        originWhitelist={['*']}
        scrollEnabled={false}
        javaScriptEnabled
        androidLayerType="hardware"
        setSupportMultipleWindows={false}
        onMessage={handleMessage}
        overScrollMode="never"
        bounces={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        style={{ width: size, height: size, backgroundColor: 'transparent' }}
        containerStyle={{ backgroundColor: 'transparent' }}
      />
    </View>
  );
}
