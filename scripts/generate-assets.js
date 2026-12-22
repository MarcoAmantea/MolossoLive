// Export the same three brand masters for Expo, Android and the web.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { monochrome } = require('./notification-icon.cjs');

const out = path.resolve(__dirname, '../assets/images');
const size = 1024;
const transparent = { width:size, height:size, channels:4, background:'#00000000' };

async function mark(name, width) {
  const input = path.resolve(__dirname, '../assets/brand', name+'.png');
  const {width:w, height:h, hasAlpha} = await sharp(input).metadata();
  assert.ok(w===h && hasAlpha, 'Expected a square transparent master: '+name);
  // Drop nearly transparent noise before antialiasing at launcher sizes.
  const source = await sharp(input).linear([1,1,1,1.14],[0,0,0,-28]).png().toBuffer();
  return sharp(source).resize(width).png().toBuffer();
}

// Keep the vertical shirt stripes on a separate full-bleed layer. The
// launcher crops the central 72dp of a 108dp canvas before applying its mask.
function background(adaptive) {
  const stripe = adaptive ? 122 : 182;
  const x = (size-stripe)/2;
  return Buffer.from(`<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="fabric" x2="0" y2="1">
        <stop stop-color="#232029"/><stop offset=".52" stop-color="#0C0B10"/><stop offset="1" stop-color="#050508"/>
      </linearGradient>
      <linearGradient id="red" x2="0" y2="1">
        <stop stop-color="#9D071C"/><stop offset=".5" stop-color="#460715"/><stop offset="1" stop-color="#200610"/>
      </linearGradient>
    </defs>
    <rect width="1024" height="1024" fill="url(#fabric)"/>
    ${[-3,-1,1,3].map(n=>`<rect x="${x+stripe*n}" width="${stripe}" height="1024" fill="url(#red)"/>`).join('')}
  </svg>`);
}

async function generate() {
  await fs.mkdir(out,{recursive:true});
  const icon = await sharp(background(false)).composite([{input:await mark('mascot',890)}]).png().toBuffer();
  const foreground = sharp({create:transparent}).composite([{input:await mark('mascot',580)}]);
  const crest = sharp({create:transparent}).composite([{input:await mark('molosso',972)}]);
  const outputs = [
    ['icon.png', sharp(icon).removeAlpha(), size, false],
    ['adaptive-icon.png', foreground, size, true],
    ['adaptive-background.png', sharp(background(true)).removeAlpha(), size, false],
    ['adaptive-monochrome.png', sharp({create:transparent}).composite([{input:await monochrome(594)}]), size, true],
    ['notification.png', sharp(await monochrome(96)), 96, true],
    ['crest.png', crest, size, true],
    ['mascot.png', sharp(await mark('mascot',512)), 512, true],
    ['favicon.png', sharp(icon).resize(64).removeAlpha(), 64, false],
  ];
  for (const [file,pipeline,width,alpha] of outputs) {
    const target = path.join(out,file);
    await pipeline.png({compressionLevel:9}).toFile(target);
    const meta = await sharp(target).metadata();
    assert.deepEqual([meta.width,meta.height,meta.hasAlpha],[width,width,alpha]);
    if (file==='adaptive-icon.png'||file==='adaptive-monochrome.png') {
      // Check the actual silhouette against Android's circular 66dp safe zone.
      const mask = await sharp(target).extractChannel('alpha').raw().toBuffer();
      const radius = width*33/108;
      for(let i=0;i<mask.length;i++) {
        if(mask[i]<16) continue;
        const x=i%width+0.5-width/2, y=Math.floor(i/width)+0.5-width/2;
        assert.ok(x*x+y*y<=radius*radius,file+' extends outside the Android safe zone');
      }
    }
    console.log(`${file}  ${width}×${width}  ${alpha?'RGBA':'RGB'}`);
  }
}
generate().catch(err=>{console.error(err); process.exitCode=1;});
