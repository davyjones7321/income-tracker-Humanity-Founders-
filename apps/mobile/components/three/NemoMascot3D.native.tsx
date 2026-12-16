import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ComponentType, Ref } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview';

import { buildSceneHtml } from './scenes/html';
import { SCENE_BUNDLE_JS } from './scenes/sceneBundle.generated';
import type { NemoMascot3DProps } from './types';

const DEFAULT_SIZE = 240;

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

/**
 * Native renderer for the 3D Nemo companion.
 *
 * The identical `sceneRuntime.js` runs inside a WebView (bundled with its own
 * copy of three) so the character looks the same on iOS, Android and web. Touch
 * drag and tap are handled inside the WebView; taps come back as a message.
 */
export default function NemoMascot3D({
  mood = 'idle',
  size = DEFAULT_SIZE,
  interactive = true,
  onTap,
  accessibilityLabel,
  style,
}: NemoMascot3DProps) {
  const webRef = useRef<SceneWebViewHandle | null>(null);
  const readyRef = useRef(false);
  const errorRef = useRef<string | null>(null);
  const onTapRef = useRef<NemoMascot3DProps['onTap']>(undefined);

  useEffect(() => {
    onTapRef.current = onTap;
  }, [onTap]);

  // Built once: later option changes travel through injectJavaScript.
  const html = useMemo(() => buildSceneHtml(SCENE_BUNDLE_JS, { kind: 'nemo', mood }), []);

  const syncAll = useCallback(() => {
    const target = webRef.current;
    if (!target || !readyRef.current) return;
    target.injectJavaScript(
      `window.__nemoSetMood && window.__nemoSetMood(${JSON.stringify(mood)});window.__nemoSetInteractive && window.__nemoSetInteractive(${
        interactive ? 'true' : 'false'
      });true;`,
    );
  }, [mood, interactive]);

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
    if (payload.type === 'tap') {
      onTapRef.current?.();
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
      accessibilityLabel={accessibilityLabel ?? 'Nemo, your 3D money companion'}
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
