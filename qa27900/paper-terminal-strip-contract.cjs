'use strict';
const assert=require('node:assert/strict');
const M=require('../js/panels-matte-cells');
const w=420,h=650;
function fixture({mirror=false,bridge=10,connected=false,bridgeGap=13}={}){
  const pixels=new Uint8ClampedArray(w*h*4).fill(255);
  function block(l,t,r,b){
    for(let y=t;y<b;y++)for(let x=l;x<r;x++){
      const k=4*(y*w+(mirror?w-1-x:x));
      pixels.set(((x/9|0)+(y/11|0))%2?[165,101,137,255]:[25,54,76,255],k);
    }
  }
  block(11,0,123,502); // tall scene that spans the three right rows
  block(132,20,405,133);block(139,150,396,316);block(132,327,405,502);
  block(11,502+bridgeGap,405,630); // wider terminal material
  block(20,495,20+bridge,531);block(390-bridge,495,390,531);
  if(connected)block(118,430,140,449);
  return pixels;
}
function analyze(opts){
  const logs=[],panels=M.analyzeRGBA(fixture(opts),w,h,m=>logs.push(m));
  assert(panels.every(M.validPanel));
  return {panels,split:logs.some(v=>v.includes('separated two paper cells'))};
}
for(const mirror of [false,true]){
  const {panels,split}=analyze({mirror});
  assert(split);assert.equal(panels.length,5);
  const tall=panels.find(p=>p.y===0),low=panels.find(p=>p.y>.49&&p.y<.52),tail=panels.find(p=>p.y>.76);
  assert(tall&&low&&tail);
  assert(tall.w<.30&&tall.h>.76);
  assert(low.w>.60&&low.h>.25&&low.y+low.h<=tail.y+1e-10);
  assert(tail.w>.90&&tail.h<.22);
  assert(mirror?tall.x>low.x:tall.x<low.x);
}
for(const opts of [{bridge:39},{connected:true},{bridgeGap:2}]){
  assert.equal(analyze(opts).split,false,'Must abstain without a broad separator or two independent upper cells');
}
console.log('Passed: original and reflected layouts; wide connection, merged upper art and thin separator abstention.');
