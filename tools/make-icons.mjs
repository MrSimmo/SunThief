// Draws the app icons with a headless browser and writes PNGs to app/icons/.
// The mark is the relic: a rayed sun with the bite of the eclipse, over the two halves of the world.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const svg = (safe) => { // `safe` shrinks the mark so masks cannot clip it
  const rays = Array.from({ length: 16 }, (_, i) => `<path d="M-13 -148L0 ${i % 2 ? -186 : -212}L13 -148Z" transform="rotate(${i * 22.5})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs><clipPath id="low"><rect x="-512" y="26" width="1024" height="600"/></clipPath><clipPath id="disc"><circle r="128"/></clipPath></defs>
  <rect width="512" height="512" fill="#2E9BD6"/><rect y="282" width="512" height="230" fill="#1B1730"/>
  <g transform="translate(256 256) scale(${safe})">
    <g fill="#E88A00" transform="translate(0 9)">${rays}<circle r="150"/></g>
    <g fill="#FFC21A">${rays}<circle r="150"/></g>
    <circle r="128" fill="#E88A00"/><circle r="122" fill="#FFE08A"/>
    <g clip-path="url(#low)"><circle r="122" fill="#17131F"/></g>
    <g fill="none" stroke="#E88A00" stroke-width="9"><circle r="139"/></g>
  </g></svg>`;
};
const out = new URL('../app/icons/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
for (const [name, size, safe] of [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['maskable-512.png', 512, 0.8], ['apple-touch-icon.png', 180, 0.92]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{width:100vw;height:100vh;display:block}</style>${svg(safe)}`);
  await writeFile(new URL(name, out), await page.screenshot());
  await page.close();
}
await browser.close();
