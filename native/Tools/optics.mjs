// Deterministic data for the UE material compiler: a linear RGBA relief map
// (two tangent slopes, roughness, occlusion), and a Radiance environment
// sampled by the movable sky light. No run-time file processing.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";
const out = process.argv[2];
const clamp = x => Math.min(1, Math.max(0, x));
const tau = 2 * Math.PI;

function word(n) {
  const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b;
}
function chunk(type, bytes) {
  const b = Buffer.concat([Buffer.from(type), bytes]);
  let crc = -1;
  for (const x of b) {
    crc ^= x;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return Buffer.concat([word(bytes.length), b, word(~crc)]);
}

let seed = 107;
function dice() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296 - .5;
}
function relief(name, wood) {
  const n = 512, mask = n - 1, h = new Float32Array(n*n);
  const value = (x,y) => h[(x & mask)+(y & mask)*n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = tau*x/n, v = tau*y/n;
    const t = v+.018*Math.sin(3*u+v)+.004*Math.cos(9*u-2*v)+.009*Math.cos(u-12*v);
    const fibre = Math.sin(74*t) + .63*Math.cos(126*t) + .35*Math.sin(41*t+u*2);
    h[x+y*n] = wood ? .066*fibre + .043*dice() + .018*Math.cos(11*u+32*t)
                     : .15*dice()+.017*Math.sin(131*u+v)+.017*Math.cos(113*v-u);
  }
  // Fine, discontinuous scratches across the finish. Wrapped at both ends.
  for(let i=0;i<1100;i++){
    const x=n*(.5+dice()), y=n*(.5+dice()), a=dice()*(wood?.35:tau);
    const len=Math.floor(3+(.5+dice())**4*46);
    for(let j=0;j<len;j++)h[(Math.floor(x+Math.cos(a)*j)&mask)+n*(Math.floor(y+Math.sin(a)*j)&mask)]-=.095*Math.sin(j*Math.PI/len);
  }
  const data=Buffer.alloc(n*(n*4+1));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*(n*4+1)+1+4*x, f=value(x,y);
    data[i]=Math.round(255*clamp(.5+(value(x-1,y)-value(x+1,y))*.6));
    data[i+1]=Math.round(255*clamp(.5+(value(x,y-1)-value(x,y+1))*.6));
    data[i+2]=Math.round(255*clamp(.54-1.6*f+.21*dice()));
    data[i+3]=Math.round(255*clamp(.95+f*.85));
  }
  writeFileSync(join(out,name+'.png'), Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',Buffer.concat([word(n),word(n),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))
  ]));
}
relief('grain_data',true);
relief('patina_data',false);

// Distant radiance of a candlelit great hall. Panes of leaded glass,
// warm highlights at the horizon and a cool bounce from high windows.
const w=512,h=256, parts=[Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y '+h+' +X '+w+'\n')];
const mod=(x,y)=>(x%y+y)%y;
for(let j=0;j<h;j++){
  const row=Buffer.alloc(4*w);
  const el=Math.PI*(.5-(j+.5)/h);
  for(let i=0;i<w;i++){
    const a=tau*(i+.5)/w, u=mod(a+Math.PI/8,Math.PI/4)-Math.PI/8;
    const sky = .075 + .13 * Math.max(0,Math.sin(el));
    const dark = el<0?.23:1;
    const c=[sky*.91*dark,sky*.93*dark,sky*1.17*dark];
    const glass = Math.abs(u)<.188 && el>.075 && el<.96-1.28*Math.abs(u)
      && mod(u+.188,.094)>.013 && mod(el-.075,.155)>.018;
    if(glass) {
      const sun = Math.pow(Math.max(0,Math.cos(a-.7)),6);
      const k=.62+3.8*sun;
      c[0]+=k*(.78+sun*.5); c[1]+=k*.97; c[2]+=k*(1.22-.5*sun);
    }
    const lamp=15*Math.exp(-Math.pow((Math.abs(u)-.307)/.028,2)-Math.pow((el-.08)/.108,2));
    c[0]+=lamp;c[1]+=lamp*.5;c[2]+=lamp*.14;
    const e=1+Math.floor(Math.log2(Math.max(...c)));
    for(let channel=0;channel<3;channel++)row[i+channel*w]=c[channel]*Math.pow(2,8-e);
    row[i+3*w]=128+e;
  }
  parts.push(Buffer.from([2,2,w>>8,w&255]));
  for(let i=0;i<4*w;i+=128)parts.push(Buffer.from([128]),row.subarray(i,i+128));
}
writeFileSync(join(out,'hall.hdr'),Buffer.concat(parts));
