'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const scripts=['panels-firm-enclosure-groups','panels-paper-row','panels-ragged-insets']
  .map(name=>fs.readFileSync(path.join(__dirname,'..','js',name+'.js'),'utf8'));
const detector=new Function(scripts.join('\n')+';return PanelRaggedInsets;')();

function fixture(w,h,count,{open=false,lower=true}={}) {
  const rgba=new Uint8ClampedArray(w*h*4).fill(255),white=new Uint8Array(w*h).fill(1);
  const roof=Math.round(.07*h),contact=Math.round(.36*h),floor=Math.round(.405*h);
  const low=Math.round(.75*h),end=Math.round(.82*h);
  function paint(x,y,color) {
    const i=y*w+x;
    rgba.set(color,i*4);
    white[i]=0;
  }
  for (let y=contact;y<end;y++) for (let x=0;x<w;x++) paint(x,y,[98,176,187]);
  const col=w/count;
  for (let i=0;i<count;i++) for (let x=Math.ceil(i*col+9);x<(i+1)*col-9;x++) {
    const bottom=floor+(i===1 ? Math.round(4*Math.sin(x/18)) : 0);
    for(let y=roof+Math.round(3*Math.sin(x/12));y<=bottom;y++) {
      const ink=x<Math.ceil(i*col+12) || x>(i+1)*col-13 || y>bottom-4;
      paint(x,y,ink ? [30,22,38] : [169,69,85]);
    }
    if (open && i===1) {
      const from=[169,69,85],to=[98,176,187];
      for(let y=contact-4;y<=floor+24;y++) {
        const t=Math.max(0,Math.min(1,(y-contact+4)/(floor-contact+28)));
        paint(x,y,from.map((v,k)=>Math.round(v*(1-t)+to[k]*t)));
      }
    }
  }
  if (lower) for(let x=Math.round(.19*w);x<.91*w;x++) {
    const top=low+Math.round(2*Math.sin(x/25));
    for(let y=top;y<.94*h+Math.round(3*Math.sin(x/18));y++)
      paint(x,y,y<top+4 ? [30,22,38] : [195,105,28]);
  }
  return {w,h,rgba,white,floor,roof,low};
}

for(const [w,h,count] of [[450,650,3],[510,720,4]]) {
  const s=fixture(w,h,count),cells=detector.masks(s);
  assert.equal(cells.length,count+2);
  const at=(c,x,y)=>cells[c].mask[Math.floor(y)*w+Math.floor(x)];
  for(let i=0;i<count;i++) {
    const x=(i+.5)*w/count;
    assert.equal(at(i,x,s.roof+10),1);
    assert.equal(at(i,x,s.floor+12),0);
    assert.equal(at(count,x,s.floor+12),1);
  }
  assert.equal(at(count,.5*w,.6*h),1);
  assert.equal(at(count+1,.5*w,s.low+12),1);
  for(let i=0;i<w*h;i++) assert.ok(cells.reduce((sum,c)=>sum+c.mask[i],0)<=1);
}
assert.deepEqual(detector.masks(fixture(450,650,3,{lower:false})),[]);
assert.deepEqual(detector.masks(fixture(450,650,3,{open:true})),[]);
console.log('Passed independent row sizes, irregular rims, foreground ownership and missing inset.');
