'use strict';
// BekLang logosini yasaydi: tishli halqa (g'ildirak) va markazda qalin "B".
// Ishlatish: node scripts/make-logo.js
// Natija: icons/beklang-logo.svg (katta, tafsilotli), icons/bek-file.svg (16px fayl ikonkasi uchun soddaroq)

const fs = require('fs');
const path = require('path');

const f = (n) => Number(n.toFixed(3));

/** Tishli g'ildirak konturi: trapetsiya tishlar. */
function gearPath(cx, cy, rRoot, rTip, teeth, topRatio = 0.42, baseRatio = 0.62) {
    const step = (Math.PI * 2) / teeth;
    const pts = [];
    for (let i = 0; i < teeth; i++) {
        const a = i * step - Math.PI / 2;
        const baseHalf = (step * baseRatio) / 2;
        const topHalf = (step * topRatio) / 2;
        const p = (r, ang) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
        pts.push(p(rRoot, a - step / 2));
        pts.push(p(rRoot, a - baseHalf));
        pts.push(p(rTip, a - topHalf));
        pts.push(p(rTip, a + topHalf));
        pts.push(p(rRoot, a + baseHalf));
    }
    return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L') + ' Z';
}

function circlePath(cx, cy, r) {
    return `M${f(cx + r)} ${f(cy)} A${r} ${r} 0 1 0 ${f(cx - r)} ${f(cy)} A${r} ${r} 0 1 0 ${f(cx + r)} ${f(cy)} Z`;
}

/** Qalin geometrik "B": tashqi kontur va ikkita ichki bo'shliq (evenodd). 0..10 x 0..14 o'lchamda. */
const B_PATH = [
    'M0 0 H5.6 C8.1 0 9.6 1.3 9.6 3.4 C9.6 4.8 8.8 5.9 7.6 6.4 C9.2 6.9 10.3 8.2 10.3 10 C10.3 12.4 8.5 14 5.8 14 H0 Z',
    'M3 2.5 V5.4 H5.3 C6.3 5.4 6.8 4.9 6.8 3.95 C6.8 3 6.3 2.5 5.3 2.5 Z',
    'M3 7.8 V11.5 H5.6 C6.7 11.5 7.3 10.8 7.3 9.65 C7.3 8.5 6.7 7.8 5.6 7.8 Z',
].join(' ');

function bAt(cx, cy, height) {
    const s = height / 14;
    const w = 10.3 * s;
    // Optik markaz: harf biroz o'ngga og'ir, shuning uchun ozgina chapga suriladi
    const x = cx - w / 2 + 0.15 * s;
    const y = cy - height / 2;
    return `<path fill-rule="evenodd" d="${B_PATH}" transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"/>`;
}

// --- Katta logo (128 va undan katta o'lchamlar uchun) -----------------------
function bigLogo() {
    const C = 64;
    const ring = gearPath(C, C, 50, 60, 24) + ' ' + circlePath(C, C, 39);
    // Halqadagi parchinlar (rivet) — 6 ta, teng oraliqda
    const rivets = [];
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2 + Math.PI / 6;
        rivets.push(circlePath(C + 44.5 * Math.cos(a), C + 44.5 * Math.sin(a), 2.6));
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <title>BekLang</title>
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#F4813F"/>
      <stop offset="1" stop-color="#C2410C"/>
    </linearGradient>
  </defs>
  <path fill="url(#metal)" fill-rule="evenodd" d="${ring} ${rivets.join(' ')}"/>
  <circle cx="${C}" cy="${C}" r="35" fill="#1F2328"/>
  <g fill="#F4813F">${bAt(C, C, 42)}</g>
</svg>
`;
}

// --- Fayl ikonkasi (16px da ham o'qiladi) -----------------------------------
function fileIcon() {
    const C = 16;
    const ring = gearPath(C, C, 12.6, 15.6, 14, 0.44, 0.66) + ' ' + circlePath(C, C, 10.4);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <g fill="#E8590C">
    <path fill-rule="evenodd" d="${ring}"/>
    ${bAt(C, C, 13.2)}
  </g>
</svg>
`;
}

// --- Bir rangli (status bar va boshqa joylar uchun) --------------------------
function monoIcon() {
    const C = 16;
    const ring = gearPath(C, C, 12.6, 15.6, 14, 0.44, 0.66) + ' ' + circlePath(C, C, 10.4);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <g fill="currentColor">
    <path fill-rule="evenodd" d="${ring}"/>
    ${bAt(C, C, 13.2)}
  </g>
</svg>
`;
}

// --- Jadval fayli (.bekdb) ikonkasi: o'sha g'ildirak, firuza rangda, ichida "baza" silindri ----
function dbIcon() {
    const C = 16;
    const ring = gearPath(C, C, 12.6, 15.6, 14, 0.44, 0.66) + ' ' + circlePath(C, C, 10.4);
    // Silindr: tepa ellips, tana va pastki yoy
    const cyl = 'M10.5 11.2 C10.5 9.6 21.5 9.6 21.5 11.2 L21.5 20.8 C21.5 22.4 10.5 22.4 10.5 20.8 Z';
    const rim = 'M10.5 11.2 C10.5 12.8 21.5 12.8 21.5 11.2 M10.5 16 C10.5 17.6 21.5 17.6 21.5 16';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <path fill="#0FA3A3" fill-rule="evenodd" d="${ring}"/>
  <path fill="#0FA3A3" d="${cyl}"/>
  <path fill="none" stroke="#FFFFFF" stroke-width="1.2" d="${rim}"/>
</svg>
`;
}

const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'beklang-logo.svg'), bigLogo());
fs.writeFileSync(path.join(out, 'bek-file.svg'), fileIcon());
fs.writeFileSync(path.join(out, 'bek-mono.svg'), monoIcon());
fs.writeFileSync(path.join(out, 'bekdb-file.svg'), dbIcon());
console.log('icons/ yozildi');
