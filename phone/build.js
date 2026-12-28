// npm run phone: writes index.html, one file with everything inside, for any static host
import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
let html = await readFile(new URL('public/index.html', root), 'utf8');
const swap = (s, from, to) => {
  if (s.split(from).length !== 2) throw new Error('Build: text not found exactly once: ' + from);
  return s.replace(from, () => to);
};
const [whole, script] = html.match(/<script type="module">([\s\S]*?)<\/script>/);

let js = swap(script, "const BRANDS =", "import { api } from '../phone/live.js';\nconst BRANDS =");
const a = js.indexOf('async function post('), b = js.indexOf('const search =');
js = js.slice(0, a) + 'const post = async (path, data) => api[path](data);\n' + js.slice(b);
js = swap(js, "has('demo') || !(await (await fetch('/api/health')).json()).ok;", "has('demo');");
// Transitous asks web apps to show a contact. On GitHub Pages that is the project page.
js += `
const who = location.hostname.match(/^([\\w-]+)\\.github\\.io$/);
if (who) {
  const link = document.createElement('a');
  link.href = 'https://github.com/' + who[1] + '/' + (location.pathname.split('/')[1] || who[0]);
  link.textContent = 'Code & contact';
  document.querySelector('footer').append(' · ', link);
}`;
const out = await build({
  stdin: { contents: js, resolveDir: new URL('public', root).pathname, loader: 'js' },
  bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'inline',
  banner: { js: 'var process={env:{}};' },
});
html = swap(html, whole, '<script type="module">' + out.outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>');
for (const w of ['500', '700']) {
  const font = (await readFile(new URL(`public/fonts/${w}.woff2`, root))).toString('base64');
  html = swap(html, `url(fonts/${w}.woff2)`, `url(data:font/woff2;base64,${font})`);
}
const icon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#ffd400"/><path d="M32 8v48" stroke="#0b4aa8" stroke-width="10"/><circle cx="32" cy="32" r="13" fill="#cf1f2e"/></svg>')}`;
html = swap(html, '<style>\n@font-face', `<meta name="mobile-web-app-capable" content="yes"><meta name="theme-color" content="#ffd400"><link rel="icon" href="${icon}">\n<style>\n@font-face`);
await writeFile(new URL('index.html', root), html);
console.log('index.html', Math.round(html.length / 1024), 'KB');
