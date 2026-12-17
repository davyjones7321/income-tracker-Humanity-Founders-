import type { SceneOptions } from '../types';

/** Warm paper, straight from the design tokens. */
const PAPER = '#FFFCF8';

function toScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Bridge that runs inside the WebView after the scene bundle.
 * - sizes the canvas to devicePixelRatio (capped at 2)
 * - mounts the scene through `window.NemoScenes`
 * - posts `{type:'ready'|'tap'|'error'}` back to React Native
 * - exposes `window.__nemoSetMood` / `__nemoSetProgress` / `__nemoSetAllocation`
 *   / `__nemoSetInteractive` / `__nemoPoke` for `injectJavaScript`
 * - accepts the same commands as `window` messages
 */
function buildBridge(optionsJson: string): string {
  return `
(function () {
  var post = function (message) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      }
    } catch (error) {}
  };

  window.__nemoPost = post;

  window.onerror = function (message, source, line, column) {
    var text = message == null ? 'Unknown scene error' : String(message);
    if (line) text += ' (line ' + line + ':' + (column || 0) + ')';
    post({ type: 'error', message: text });
    return false;
  };

  var controller = null;

  function report(error) {
    var message = error && error.message ? error.message : String(error);
    post({ type: 'error', message: message });
  }

  function forward(name) {
    return function () {
      if (!controller || typeof controller[name] !== 'function') return true;
      try {
        controller[name].apply(controller, arguments);
      } catch (error) {
        report(error);
      }
      return true;
    };
  }

  window.__nemoSetMood = forward('setMood');
  window.__nemoSetProgress = forward('setProgress');
  window.__nemoSetInteractive = forward('setInteractive');
  window.__nemoSetAllocation = forward('setAllocation');
  window.__nemoPoke = forward('poke');
  window.__nemoResize = forward('resize');

  function handleMessage(event) {
    var data = event && event.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch (error) {
        return;
      }
    }
    if (!data || typeof data !== 'object' || !data.type) return;
    if (data.type === 'setMood') window.__nemoSetMood(data.mood);
    else if (data.type === 'setProgress') window.__nemoSetProgress(data.progress);
    else if (data.type === 'setAllocation') window.__nemoSetAllocation(data.essentials, data.savings, data.spending);
    else if (data.type === 'setInteractive') window.__nemoSetInteractive(data.interactive);
    else if (data.type === 'poke') window.__nemoPoke();
  }

  window.addEventListener('message', handleMessage);
  // Android (pre-Chromium WebView) delivers postMessage through the document.
  document.addEventListener('message', handleMessage);

  function boot() {
    var canvas = document.getElementById('scene');
    if (!canvas) {
      post({ type: 'error', message: 'Scene canvas missing' });
      return;
    }

    function sizeCanvas() {
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
      var width = Math.max(1, Math.round(window.innerWidth || 1));
      var height = Math.max(1, Math.round(window.innerHeight || 1));
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }

    sizeCanvas();

    if (!window.NemoScenes || typeof window.NemoScenes.mount !== 'function') {
      post({ type: 'error', message: 'Scene bundle did not load' });
      return;
    }

    var sceneOptions = ${optionsJson};
    sceneOptions.onTap = function () {
      post({ type: 'tap' });
    };

    try {
      controller = window.NemoScenes.mount(canvas, sceneOptions);
    } catch (error) {
      report(error);
      return;
    }

    window.addEventListener('resize', function () {
      sizeCanvas();
      if (controller && typeof controller.resize === 'function') controller.resize();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () {
        sizeCanvas();
        if (controller && typeof controller.resize === 'function') controller.resize();
      }, 240);
    });

    post({ type: 'ready' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
`;
}

/**
 * Builds the complete mobile-web document that hosts one scene inside a WebView.
 * No network requests, no external fonts, no framework: paper background,
 * transparent WebGL canvas, inline bundle.
 */
export function buildSceneHtml(bundle: string, options: SceneOptions): string {
  const safeBundle = bundle.replace(/<\/script/gi, '<\\/script');
  const bridge = buildBridge(toScriptJson(options));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover" />
<meta name="color-scheme" content="light" />
<meta name="format-detection" content="telephone=no" />
<title>Nemo</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background: transparent;
    overflow: hidden;
    touch-action: none;
    overscroll-behavior: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  #scene {
    display: block;
    width: 100%;
    height: 100%;
    background: transparent;
    touch-action: none;
    outline: none;
  }
</style>
</head>
<body>
<canvas id="scene"></canvas>
<script>${safeBundle}</script>
<script>${bridge}</script>
</body>
</html>`;
}
