#!/usr/bin/env node
/**
 * Bundles the shared Three.js scene runtime into a single self-contained IIFE
 * and emits `components/three/scenes/sceneBundle.generated.ts`.
 *
 * The native WebView cannot resolve npm modules, so the scene code plus its own
 * copy of `three` has to travel as one string. The web renderer imports the same
 * `sceneRuntime.js` directly, so there is exactly one implementation.
 *
 * Run from apps/mobile:  npm run scene:bundle
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(projectRoot, 'components', 'three', 'scenes', 'sceneBundle.generated.ts');

const entry = `
import * as THREE from 'three';
import { createNemoScene, createOrbScene, createRingScene } from './components/three/scenes/sceneRuntime.js';

window.NemoScenes = {
  version: '1.0.0',
  mount: function (canvas, options) {
    var opts = options || {};
    if (opts.kind === 'orb') return createOrbScene(THREE, canvas, opts);
    if (opts.kind === 'ring') return createRingScene(THREE, canvas, opts);
    return createNemoScene(THREE, canvas, opts);
  },
};
`;

const result = await build({
  stdin: {
    contents: entry,
    resolveDir: projectRoot,
    sourcefile: 'sceneEntry.js',
    loader: 'js',
  },
  bundle: true,
  format: 'iife',
  target: 'es2018',
  minify: true,
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
  platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
});

const output = result.outputFiles && result.outputFiles[0];
if (!output) {
  throw new Error('esbuild produced no output');
}

const bundle = output.text;
if (!bundle.includes('NemoScenes')) {
  throw new Error('bundle is missing the NemoScenes mount bridge');
}

const escaped = JSON.stringify(bundle)
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const contents = `/* eslint-disable */
// AUTO-GENERATED FILE - do not edit by hand.
// Source: components/three/scenes/sceneRuntime.js
// Regenerate from apps/mobile with: npm run scene:bundle
export const SCENE_BUNDLE_JS = ${escaped};
`;

await fs.writeFile(outFile, contents, 'utf8');

const kb = (Buffer.byteLength(contents, 'utf8') / 1024).toFixed(1);
console.log(`scene bundle written: ${path.relative(projectRoot, outFile)} (${kb} kB)`);
