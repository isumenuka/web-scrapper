// generate-icons.js
// Run with: node generate-icons.js
// Generates simple SVG-based PNG icons for the extension

const fs = require('fs');
const path = require('path');

function makeSVG(size) {
  const s = size;
  const c = s / 2;
  const r = s * 0.44;
  const dot = s * 0.12;
  const stroke = Math.max(1, s * 0.06);
  const spoke = Math.max(1, s * 0.04);

  // 8 points on outer ring
  const pts = Array.from({ length: 8 }, (_, i) => {
    const angle = (i * Math.PI * 2) / 8 - Math.PI / 2;
    return {
      x: c + r * Math.cos(angle),
      y: c + r * Math.sin(angle),
    };
  });

  const lines = pts.map(p =>
    `<line x1="${c}" y1="${c}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#00d4ff" stroke-width="${spoke}" opacity="0.5"/>`
  ).join('');

  const dots = pts.map(p =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${dot * 0.6}" fill="#00d4ff"/>`
  ).join('');

  // Concentric web rings
  const ringR1 = r * 0.5;
  const ringR2 = r * 0.75;
  const ring1Pts  = pts.map(p => {
    const angle = Math.atan2(p.y - c, p.x - c);
    return `${(c + ringR1 * Math.cos(angle)).toFixed(1)},${(c + ringR1 * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
  const ring2Pts  = pts.map(p => {
    const angle = Math.atan2(p.y - c, p.x - c);
    return `${(c + ringR2 * Math.cos(angle)).toFixed(1)},${(c + ringR2 * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${s * 0.18}" fill="#0d0d1a"/>
  <circle cx="${c}" cy="${c}" r="${r}" stroke="#00d4ff" stroke-width="${stroke * 0.5}" fill="none" opacity="0.3"/>
  ${lines}
  <polygon points="${ring1Pts}" fill="none" stroke="#00d4ff" stroke-width="${spoke * 0.8}" opacity="0.35"/>
  <polygon points="${ring2Pts}" fill="none" stroke="#00d4ff" stroke-width="${spoke * 0.8}" opacity="0.35"/>
  ${dots}
  <circle cx="${c}" cy="${c}" r="${dot}" fill="#00d4ff"/>
  <circle cx="${c}" cy="${c}" r="${dot * 1.8}" fill="none" stroke="#00d4ff" stroke-width="${stroke * 0.4}" opacity="0.6"/>
</svg>`;
}

// Write SVG files (browsers can use SVGs as icons too in some contexts)
// But for Chrome extension we need PNGs — write SVGs that can be manually converted,
// or use a minimal base64 PNG fallback.

const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir);

const sizes = [16, 48, 128];

sizes.forEach(size => {
  const svg = makeSVG(size);
  const svgPath = path.join(iconsDir, `icon${size}.svg`);
  fs.writeFileSync(svgPath, svg, 'utf8');
  console.log(`Created icon${size}.svg`);
});

// Also create a simple HTML preview
const html = `<!DOCTYPE html><html><body style="background:#0d0d1a;display:flex;gap:20px;padding:20px;align-items:center">
${sizes.map(s => `<img src="icon${s}.svg" width="${s}" height="${s}" style="image-rendering:pixelated">`).join('\n')}
</body></html>`;
fs.writeFileSync(path.join(iconsDir, 'preview.html'), html);
console.log('Created icons/preview.html — open to preview icons');
console.log('\nFor PNG conversion, open Chrome and visit the SVGs, or use any SVG→PNG tool.');
console.log('Place the converted PNGs as: icons/icon16.png, icons/icon48.png, icons/icon128.png');
