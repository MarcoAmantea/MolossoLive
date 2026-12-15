// Offline production tool. Usage: node scripts/generate-sounds.cjs <CC0 mp3 directory> [ffmpeg]
// Files are named after the Freesound ID. See assets/audio/SOURCES.md.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const dir=path.resolve(__dirname,'../assets/audio');
const root=process.argv[2];
if(!root) throw Error('Specifica la cartella dei campioni CC0. Vedi assets/audio/SOURCES.md');
const rate=44100, tau=2*Math.PI;
const seconds=t=>Math.round(t*rate);
const sources=new Map();
let seed=1910;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function sample(id){
  if(!sources.has(id)){
    const b=execFileSync(process.argv[3]||'ffmpeg',['-v','error','-i',path.join(root,id+'.mp3'),'-ac','2','-ar',String(rate),'-f','s16le','pipe:1'],{maxBuffer:48*1024*1024});
    sources.set(id,new Int16Array(b.buffer,b.byteOffset,b.length/2));
  }
  return sources.get(id);
}
function mix(duration,loop=false){
  const frames=seconds(duration);
  const a=new Float64Array(frames*2);
  function put(start,len,fn,gain=1,fadeIn=.007,fadeOut=.07,pan=0){
    for(let i=0,n=seconds(len),s=seconds(start);i<n;i++){
      const frame=loop?(s+i+frames)%frames:s+i;
      if(frame<0||frame>=frames)continue;
      const t=i/rate,env=gain*Math.min(1,t/fadeIn,(len-t)/fadeOut);
      const left=fn(i,0,t),right=fn(i,1,t);
      a[2*frame]+=env*left*(1-pan);
      a[2*frame+1]+=env*right*(1+pan);
    }
  }
  function clip(id,offset,start,len,gain,speed=1,attack=.007,release=.06,pan=0){
    const src=sample(id),base=seconds(offset);
    if(base+seconds(len*speed)>=src.length/2)throw Error('Insufficient audio '+id);
    put(start,len,(i,c)=>{
      const x=base+i*speed,k=Math.floor(x),ix=2*k+c;
      return (src[ix]+(x-k)*(src[ix+2]-src[ix]))/32768;
    },gain,attack,release,pan);
  }
  // Diffuse reflections between terraces, no feedback across separate sounds.
  function space(amount){
    const dry=a.slice();
    for(let k=0;k<19;k++){
      const d=seconds(.037+k*.026+(.015*rnd()));
      const amp=amount*Math.exp(-k/7)*(.65+.45*rnd())*(k%3===0?-1:1);
      const pan=rnd()*.6-.3;
      for(let j=loop?0:d;j<frames;j++){
        const ix=2*((j-d+frames)%frames);
        a[2*j]+=amp*dry[ix+1]*(1+pan);
        a[2*j+1]+=amp*dry[ix]*(1-pan);
      }
    }
  }
  function drum(t,v,pitch=1,pan=0){
    clip(151812,0,t,1.05,v*1.1,pitch,.002,.25,pan);
    clip(364685,2.673,t+.003,.32,v*.48,pitch*1.12,.001,.13,-pan);
    clip(189821,1.773,t+.004,.12,v*.64,pitch,.001,.055,pan);
  }
  function clap(t,v){
    for(let i=0;i<11;i++){
      clip(189821,[.604,1.197,1.777,2.358][i%4],t+.047*rnd(),.18,v*(.32+rnd()*.39),.86+.33*rnd(),.003,.075,rnd()-.5);
    }
  }
  function horn(t,d,pitch,v){
    clip(64476,.45,t,d,v*.53,pitch,.014,.11,-.16);
    clip(414208,0,t+.041,d,v*.52,pitch*.98,.02,.08,.23);
  }
  function render(file,drive=1.5){
    let peak=0;
    for(let i=0;i<a.length;i++){
      const time=i/2/rate;
      const envelope=loop?1:Math.max(0,Math.min(1,time/.003,(duration-time)/.3));
      a[i]=Math.tanh(a[i]*drive)*envelope;
      peak=Math.max(peak,Math.abs(a[i]));
    }
    const b=Buffer.alloc(44+frames*4);
    b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);
    b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);
    b.write('data',36);b.writeUInt32LE(frames*4,40);
    for(let i=0;i<a.length;i++)b.writeInt16LE(Math.round(27700*a[i]/peak),44+i*2);
    fs.writeFileSync(path.join(dir,file+'.wav'),b);
  }
  return {put,clip,drum,clap,horn,space,render};
}
{
  const m=mix(8,true);
  for(let bar=0;bar<4;bar++){
    const pattern=[[0,1],[.255,.61],[.51,.85],[1,1],[1.257,.61],[1.50,.86]];
    if(bar===1)pattern.push([1.745,.48]);
    if(bar===3)pattern.push([1.625,.4],[1.75,.58],[1.875,.76]);
    for(const [t,g] of pattern)m.drum(bar*2+t,g,g>.8?1.06:1.28,rnd()*.24-.12);
  }
  m.space(.12);m.render('tamburo',1.45);
}
{
  const m=mix(8,true);
  for(let i=0;i<4;i++){m.clap(i*2,1);m.clap(i*2+.25,.82);m.clap(i*2+1,1.2);m.clap(i*2+1.50,.94)}
  m.clip(795933,34,-.6,8.9,.26,1,.6,.6);
  m.space(.13);m.render('applausi',1.3);
}
{
  const m=mix(12,true);
  m.clip(395592,2,-1.3,14,2.25,1,2,2);
  m.clip(39972,67,1,10.8,.47,1,1.2,1.5);
  m.clip(795933,15,-.5,13,.16,1,.9,.9);
  m.space(.14);m.render('curva');
}
{
  const m=mix(8.5);
  m.clip(39972,62.76,0,7,1.04,1,.10,2.5);
  m.clip(353418,47.26,.04,4.6,.89,.98,.11,1.9);
  m.clip(429422,.09,1.4,6.72,.37,1,.34,1.85);
  m.clip(395592,2.2,.01,8.2,2.2,1,.2,1.9);
  m.drum(.06,.68);m.drum(.26,.52,1.12);m.drum(.51,.81);
  m.horn(2.94,.37,.9,.23);m.horn(3.43,.93,.91,.26);
  m.space(.081);m.render('boato-gol',1.26);
}
{
  const m=mix(3.4);
  m.horn(0,.35,.92,.9);m.horn(.42,.35,.93,.94);m.horn(.85,.66,1.12,1);
  m.horn(1.67,1.02,.92,1);m.horn(1.76,.86,1.15,.42);
  m.space(.17);m.render('tromba',1.1);
}
{
  const m=mix(4.5);
  let phase=0;
  m.put(0,4,(i,c,t)=>{
    const rotation=(1-Math.exp(-4.3*t))*(.91+.1*Math.cos(tau*1.08*t))*Math.min(1,Math.pow((4-t)/1.32,1.7));
    if(c===0)phase+=tau*(110+580*rotation)/rate;
    const x=phase+.07*c;
    return rotation*(Math.sin(x)+.33*Math.sin(x*2)+.18*Math.sin(x*3)+.09*Math.sin(x*5));
  },.48,.21,.6);
  m.clip(395592,3,.1,3.8,1.5,1,.35,1.1);
  m.space(.14);m.render('sirena',1.1);
}
{
  const m=mix(4.8);
  m.clip(395592,3,0,4.5,2.4,1,.08,1.2);
  m.clip(429422,.2,1.42,3.1,.52,1,.26,1.2);
  for(const [t,len] of [[0,.22],[.42,.22],[.85,.99]]){
    let phase=0;
    m.put(t,len,(i,c,u)=>{
      if(!c)phase+=tau*(3060+35*Math.sin(135*u)-160*Math.exp(-100*u))/rate;
      return .45*Math.sin(phase)+.28*Math.sin(phase*1.056)+.24*Math.sin(phase*.977);
    },.29,.018,.039);
  }
  m.space(.14);m.render('finale',1);
}
