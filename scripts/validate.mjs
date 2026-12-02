import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const basePath = (process.env.BASE_PATH || '').replace(/^\/+|\/+$/g, '');
const pages = new Map();
for (const name of readdirSync(root, { recursive: true })) {
  if (!name.endsWith('.html')) continue;
  const file = path.join(root, name);
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<html\s+lang="en-GB"/, `${name} must use British English.`);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, `${name} must have one main heading.`);
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]);
  assert.equal(ids.length, new Set(ids).size, `IDs in ${name} must be unique.`);
  pages.set(file, { html, ids });
}
assert.ok(pages.has(path.join(root, 'index.html')), 'The homepage is missing.');

let checked = 0;
for (const [file, { html }] of pages) {
  for (const match of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    const ref = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue;
    const [address, fragment] = ref.split('#');
    let target = file;
    if (address) {
      let localPath = decodeURIComponent(address.split('?')[0]);
      const absolute = localPath.startsWith('/');
      if (absolute) {
        const prefix = basePath ? `/${basePath}/` : '/';
        assert.ok(localPath.startsWith(prefix), `Missing base path: ${ref}`);
        localPath = localPath.slice(prefix.length);
      }
      if (!localPath || localPath.endsWith('/')) localPath += 'index.html';
      target = path.resolve(absolute ? root : path.dirname(file), localPath);
      assert.ok(target.startsWith(root), `Link outside the website: ${ref}`);
      assert.ok(existsSync(target), `Missing link target: ${ref}`);
    }
    if (fragment) {
      assert.ok(pages.get(target)?.ids.includes(decodeURIComponent(fragment)), `Missing page anchor: ${ref}`);
    }
    checked += 1;
  }
}
for (const name of readdirSync(path.join(root, 'assets'))) {
  if (!name.endsWith('.css')) continue;
  const css = readFileSync(path.join(root, 'assets', name), 'utf8');
  for (const match of css.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(match[1])) continue;
    assert.ok(existsSync(path.resolve(root, 'assets', match[1])), `Missing CSS asset: ${match[1]}`);
  }
}
console.log(`Checked ${pages.size} pages and ${checked} local links and assets.`);
