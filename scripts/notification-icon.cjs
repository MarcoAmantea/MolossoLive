// Android only uses the alpha channel when tinting status and themed icons.
const sharp = require('sharp');
const path = require('node:path');

async function monochrome(width) {
  const master = path.resolve(__dirname,'../assets/brand/monochrome.png');
  const mask = await sharp(master).extractChannel('alpha').linear(1.35,-42).png().toBuffer();
  const alpha = await sharp(mask).resize(width,width).greyscale().raw().toBuffer();
  return sharp({create:{width,height:width,channels:3,background:'#ffffff'}})
    .joinChannel(alpha,{raw:{width,height:width,channels:1}}).png().toBuffer();
}
module.exports={monochrome};
if (require.main===module) {
  monochrome(96).then(icon=>require('node:fs/promises').writeFile(
    path.resolve(__dirname,'../assets/images/notification.png'),icon
  )).catch(err=>{console.error(err);process.exitCode=1;});
}
