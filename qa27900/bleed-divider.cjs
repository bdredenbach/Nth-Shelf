'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = ['panels-firm-enclosure-groups', 'panels-bleed-divider'].map(name =>
  fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8')).join('\n');
const detector = new Function(source + '; return PanelBleedDivider;')();

function fixture(w, h, leftFraction, split) {
  const rgba = new Uint8ClampedArray(4*w*h);
  const inset = new Uint8Array(w*h), foreground = new Uint8Array(w*h);
  const outside = new Uint8Array(w*h);
  const l = Math.round(leftFraction*w), r = l + Math.round(.27*w);
  const upper = [46,38,45], lower = [138,174,202], ink = [45,42,40];
  const divider = x => Math.round(h*.56 + 4*Math.sin(Math.PI*x/(w-1)));
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const i=y*w+x;
    const isInset = x>=l && x<r && y>h*.35 && y<h*.85;
    const isPaper = y<h*.18;
    const isRow = isPaper && y>h*.04 && (x%Math.round(w*.33))>10;
    let color = y>divider(x) && split(x) ? lower : upper;
    if (isInset) color = ink;
    if (isPaper) color = isRow ? ink : [255,255,255];
    rgba.set([...color,255],4*i);
    inset[i]=isInset;foreground[i]=isRow;outside[i]=isPaper && !isRow;
  }
  return {state:{w,h,rgba},inset,foreground,outside,band:{start:Math.round(.05*h),end:Math.round(.18*h)},divider,l,r};
}
function scenes(f) {
  return detector.scenes(f.state,f.inset,[f.foreground],f.outside,f.band);
}
for (const [w,h,l] of [[320,460,.08],[507,700,.55]]) {
  const f=fixture(w,h,l,()=>true);
  const result=scenes(f);
  assert.equal(result.length,2);
  const [upper,lower]=result.map(c=>c.mask);
  for (let i=0;i<w*h;i++) {
    assert.ok(!(upper[i] && lower[i]));
    if (f.inset[i] || f.foreground[i] || f.outside[i])
      assert.equal(upper[i]+lower[i],0);
  }
  for (const x of [3,Math.round(w*.45),w-4]) {
    const y=f.divider(x);
    if (f.inset[w*y+x]) continue;
    assert.equal(upper[(y-4)*w+x],1);
    assert.equal(lower[(y+4)*w+x],1);
  }
}
assert.equal(scenes(fixture(350,480,.2,()=>false)).length,0,'continuous art');
assert.equal(scenes(fixture(350,480,.2,x=>x>165)).length,0,'only one exposed margin');
assert.equal(scenes(fixture(350,480,.2,x=>x<50||x>295)).length,0,'only edge stubs');
const repeated=fixture(350,480,.3,()=>true);
for (let y=345; y<480; y++) for (let x=0; x<350; x++)
  if (!repeated.inset[y*350+x]) repeated.state.rgba.set([46,38,45,255],4*(y*350+x));
assert.equal(scenes(repeated).length,0,'two plausible dividers');
function captionAcrossDivider(topOffset) {
  const f=fixture(420,550,.08,()=>true), {w,rgba}=f.state;
  const left=258, right=342, top=f.divider(left)+topOffset, bottom=top+28;
  for (let y=top; y<bottom; y++) for (let x=left; x<right; x++) {
    const glyph = y>=top+5 && y<top+12 && x-left>=5 && x<right-4 && (x-left)%7<3;
    rgba.set(glyph ? [31,26,28,255] : [249,231,114,255],4*(y*w+x));
  }
  return {f,left,right,top,bottom};
}
const near=captionAcrossDivider(-25);
const boxed=scenes(near.f);
assert.equal(boxed.length,2,'near-edge caption has one clear owner');
for (let y=near.top; y<near.bottom; y++) for (let x=near.left; x<near.right; x++)
  assert.equal(boxed[0].mask[y*near.f.state.w+x],1,'entire caption follows the upper scene');
assert.equal(scenes(captionAcrossDivider(-14).f).length,0,'ambiguous caption ownership defers');
console.log('Passed curved dividers, mirrored insets, disjoint masks, caption ownership and abstention cases.');
