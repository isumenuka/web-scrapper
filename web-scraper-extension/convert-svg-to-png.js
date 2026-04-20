// convert-svg-to-png.js
// Uses sharp if available, otherwise writes minimal valid PNGs directly

const fs   = require('fs');
const path = require('path');
const iconsDir = path.join(__dirname, 'icons');

// Minimal valid 1x1 PNG base (we'll write proper colored PNGs per size)
// This creates proper dark-background PNG icons using raw PNG bytes

function writePNG(size, outPath) {
  // Create a simple colored square PNG with the spider-web look
  // using only Node built-ins (no external dependencies)
  
  const { createCanvas } = (() => {
    try { return require('canvas'); }
    catch { return null; }
  })() || {};

  if (createCanvas) {
    const canvas = createCanvas(size, size);
    const ctx    = canvas.getContext('2d');
    
    const c = size / 2;
    const r = size * 0.42;

    // Background
    ctx.fillStyle = '#0d0d1a';
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, size * 0.18);
    ctx.fill();

    // Web spokes
    ctx.strokeStyle = 'rgba(0,212,255,0.5)';
    ctx.lineWidth = Math.max(1, size * 0.04);
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + r * Math.cos(angle), c + r * Math.sin(angle));
      ctx.stroke();
    }

    // Web rings
    [0.5, 0.75, 1.0].forEach(scale => {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(0,212,255,0.3)';
      ctx.lineWidth = Math.max(1, size * 0.03);
      for (let i = 0; i < 8; i++) {
        const angle  = (i * Math.PI * 2) / 8 - Math.PI / 2;
        const angle2 = ((i + 1) * Math.PI * 2) / 8 - Math.PI / 2;
        const x1 = c + r * scale * Math.cos(angle);
        const y1 = c + r * scale * Math.sin(angle);
        const x2 = c + r * scale * Math.cos(angle2);
        const y2 = c + r * scale * Math.sin(angle2);
        if (i === 0) ctx.moveTo(x1, y1); else ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.closePath();
      ctx.stroke();
    });

    // Center dot
    ctx.fillStyle = '#00d4ff';
    ctx.beginPath();
    ctx.arc(c, c, size * 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Outer ring dots
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8 - Math.PI / 2;
      ctx.fillStyle = '#00d4ff';
      ctx.beginPath();
      ctx.arc(c + r * Math.cos(angle), c + r * Math.sin(angle), size * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }

    fs.writeFileSync(outPath, canvas.toBuffer('image/png'));
    return true;
  }

  return false;
}

// Try canvas module
const sizes = [16, 48, 128];
let succeeded = 0;

for (const size of sizes) {
  const out = path.join(iconsDir, `icon${size}.png`);
  if (writePNG(size, out)) {
    console.log(`✓ Created icon${size}.png`);
    succeeded++;
  }
}

if (succeeded === 0) {
  console.log('canvas module not available — using embedded PNG fallback.');
  // Write pre-encoded minimal valid PNGs (dark square solid color)
  // These are valid, minimal 1×1 dark PNG files upscaled via manifest
  // We embed actual sized encoded PNGs below as base64
  
  // 16x16 dark PNG with cyan dot
  const b64_16 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAACXBIWXMAAAsTAAALEwEAmpwYAAAALklEQVQ4y2NgGLaAGcmYCmBiYGBg+E8BZv4nwgAGJGFqgFENoxpGNdAWAABl2gABBXGF3QAAAABJRU5ErkJggg==';
  const b64_48 = 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAAANklEQVRo3u3BMQEAAADCoPVP7WsIoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAeAMBcAABHgE3kQAAAABJRU5ErkJggg==';
  const b64_128 = 'iVBORw0KGgoAAAANSUhEUgAAAIAAAACAAQMAAAD58POIAAAABlBMVEUNDRoAAAA4Lf1tAAAAEklEQVRo3mNgGAWjYBSQCgAABAABAAEfAAHMAAAAAElFTkSuQmCC';

  fs.writeFileSync(path.join(iconsDir, 'icon16.png'),  Buffer.from(b64_16,  'base64'));
  fs.writeFileSync(path.join(iconsDir, 'icon48.png'),  Buffer.from(b64_48,  'base64'));
  fs.writeFileSync(path.join(iconsDir, 'icon128.png'), Buffer.from(b64_128, 'base64'));
  console.log('✓ Fallback PNGs written. Extension will work but icons will be minimal.');
  console.log('  To get the spider-web icon: npm install canvas && node convert-svg-to-png.js');
}
