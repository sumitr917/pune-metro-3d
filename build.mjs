// Bundles the whole game (three.js included) into ONE self-contained offline HTML file: dist/PuneMetro3D.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const watch = process.argv.includes('--watch');
const dev = process.argv.includes('--dev') || watch;

async function buildOnce() {
  const t0 = Date.now();
  const res = await esbuild.build({
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: !dev,
    sourcemap: dev ? 'inline' : false,
    write: false,
    legalComments: 'none',
    logLevel: 'warning',
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\/script');
  const html = fs.readFileSync('src/index.html', 'utf8').replace('<!--GAME_SCRIPT-->', () => `<script>${js}</script>`);
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/PuneMetro3D.html', html);
  // release builds are also copied to docs/, which GitHub Pages serves
  if (!dev) { fs.mkdirSync('docs', { recursive: true }); fs.writeFileSync('docs/index.html', html); }
  console.log(`built dist/PuneMetro3D.html${dev ? '' : ' + docs/index.html'}  ${(html.length / 1024 / 1024).toFixed(2)} MB  in ${Date.now() - t0} ms`);
}

await buildOnce();
if (watch) {
  console.log('watching src/ …');
  let timer = null;
  fs.watch('src', { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => buildOnce().catch((e) => console.error(e.message)), 150);
  });
}
