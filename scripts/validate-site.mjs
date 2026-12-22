#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || path.resolve('workspace/jliu-portfolio-publish');
const pages = ['index.html', 'ceramics.html', 'photography.html', 'graphic-design.html', 'about.html', 'contact.html'];
const errors = [];
const warnings = [];

function read(rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    errors.push(`Missing file: ${rel}`);
    return '';
  }
  return fs.readFileSync(file, 'utf8');
}

for (const page of pages) {
  const html = read(page).replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, 'data:image/embedded');
  if (!html) continue;
  const bytes = fs.statSync(path.join(root, page)).size;
  if (bytes > 4_000_000) warnings.push(`${page} is ${(bytes / 1e6).toFixed(1)} MB; consider splitting assets.`);
  if (!/<title>[^<]+<\/title>/i.test(html)) errors.push(`${page}: missing <title>.`);
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) warnings.push(`${page}: missing viewport meta tag.`);

  const ids = [...html.replace(/<style[\s\S]*?<\/style>/gi, '').matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
  const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (duplicateIds.length) errors.push(`${page}: duplicate id(s): ${duplicateIds.join(', ')}`);

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\balt=["'][^"']*["']/i.test(match[0])) errors.push(`${page}: image without alt text.`);
  }

  const refs = [...html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)].map(m => m[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:|tel:|data:|about:blank|#)/i.test(ref)) continue;
    const clean = ref.split(/[?#]/)[0];
    if (clean && !fs.existsSync(path.join(root, clean))) errors.push(`${page}: broken local reference ${ref}`);
  }

  const secretPatterns = [
    [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
    [/\bghp_[A-Za-z0-9]{20,}\b/, 'GitHub token'],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/, 'GitHub token'],
    [/\bsk-[A-Za-z0-9]{20,}\b/, 'API key'],
    [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  ];
  for (const [pattern, label] of secretPatterns) {
    if (pattern.test(html)) errors.push(`${page}: possible ${label} found.`);
  }
  if (/Contact\s*—\s*add email/i.test(html)) warnings.push(`${page}: contact placeholder is still public.`);
}

const photography = read('photography.html');
const indexes = [...photography.matchAll(/data-photo-index=["'](\d+)["']/g)].map(m => Number(m[1]));
if (indexes.length) {
  const expected = Array.from({ length: indexes.length }, (_, i) => i);
  if (JSON.stringify(indexes) !== JSON.stringify(expected)) {
    errors.push('photography.html: photo indexes are missing, duplicated, or out of order.');
  }
  let supplied = 0;
  for (let i = 1; i <= 5; i++) {
    const js = read(`assets/photo-data-${i}.js`);
    supplied += (js.match(/data:image\/(?:jpeg|webp);base64,/g) || []).length;
  }
  if (supplied !== indexes.length) {
    errors.push(`photography.html: ${indexes.length} photo slots but ${supplied} supplied photos.`);
  }
}

for (const warning of warnings) console.log(`WARN  ${warning}`);
if (errors.length) {
  for (const error of errors) console.error(`ERROR ${error}`);
  console.error(`\nValidation failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`Validation passed for ${pages.length} pages${warnings.length ? ` with ${warnings.length} warning(s)` : ''}.`);
