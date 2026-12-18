// Expo single-page exports use the generated index.html for every route.
const fs=require('node:fs/promises');
const sharp=require('sharp');
async function prepare(){
  const index='dist/index.html';
  const page=await fs.readFile(index,'utf8');
  if(!page.includes('</head>'))throw Error('Head HTML mancante');
  if(page.includes('href="/manifest.webmanifest"'))return;
  for(const size of [180,192,512]){
    await sharp('assets/images/icon.png').resize(size,size).png().toFile('dist/molossolive-'+size+'.png');
  }
  const manifest={
    id:'/',name:'MolossoLive',short_name:'MolossoLive',lang:'it',start_url:'/',scope:'/',
    display:'standalone',background_color:'#0A0A0A',theme_color:'#390E19',
    icons:[192,512].map(size=>({src:'/molossolive-'+size+'.png',sizes:size+'x'+size,type:'image/png'})),
  };
  await fs.writeFile('dist/manifest.webmanifest',JSON.stringify(manifest,null,2));
  const links=`<meta name="theme-color" content="#390E19"/>
<meta name="apple-mobile-web-app-capable" content="yes"/>
<meta name="apple-mobile-web-app-title" content="MolossoLive"/>
<link rel="apple-touch-icon" sizes="180x180" href="/molossolive-180.png"/>
<link rel="manifest" href="/manifest.webmanifest"/>`;
  await fs.writeFile(index,page.replace('<html lang="en"','<html lang="it"').replace('</head>',links+'\n</head>'));
}
prepare().catch(error=>{console.error(error);process.exitCode=1});
