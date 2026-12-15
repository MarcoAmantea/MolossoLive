// Native icon sizes from the MolossoLive master.  Run from any directory with Node and Sharp.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');

const out = path.resolve(__dirname, '../assets/images');
const size = 1024;
const master = path.resolve(__dirname, '../assets/brand/molosso.png');

async function generate() {
  await fs.mkdir(out, { recursive: true });
  const mark = width => sharp(master).resize(width,width).png().toBuffer();
  const background = Buffer.from(`<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="glow"><stop stop-color="#991628"/><stop offset="1" stop-color="#0b0b0e"/></radialGradient></defs>
    <rect width="1024" height="1024" fill="url(#glow)"/></svg>`);
  const icon = await sharp(background).composite([{input:await mark(806)}]).png().toBuffer();
  // Keep the entire shield inside the circular Android safe area.
  const foreground = sharp({create:{width:size,height:size,channels:4,background:'#00000000'}})
    .composite([{input:await mark(542)}]);
  const outputs = [
    ['icon.png', sharp(icon).removeAlpha(), size, false],
    ['adaptive-icon.png', foreground, size, true],
    ['crest.png', sharp(master).resize(size), size, true],
    ['favicon.png', sharp(icon).resize(64).removeAlpha(), 64, false],
  ];
  for (const [file, pipeline, width, alpha] of outputs) {
    const target = path.join(out, file);
    await pipeline.png({ compressionLevel: 9 }).toFile(target);
    const meta = await sharp(target).metadata();
    assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [width, width, alpha]);
    console.log(`${file}  ${width}×${width}  ${alpha ? 'RGBA' : 'RGB'}`);
  }
}

generate().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
