'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = ['panels-firm-enclosure-groups', 'panels-paper-row'].map(name =>
  fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8')).join('\n');
const detector = new Function(source + ';return PanelPaperRow;')();

function fixture(w, h, count) {
  const rgba = new Uint8ClampedArray(w*h*4).fill(255);
  const white = new Uint8Array(w*h).fill(1);
  function rect(l, t, r, b, rgb) {
    for (let y=t; y<b; y++) for (let x=l; x<r; x++) {
      const i=y*w+x;
      rgba.set(rgb,4*i);
      white[i] = rgb.every(c => c > 195);
    }
  }
  const floor = Math.round(.32*h), roof = Math.round(.08*h);
  const column = Math.floor(w/count);
  rect(0,floor,w,h,[90,175,194]);
  for(let i=0; i<count; i++) {
    const l=i*column+6, r=(i+1)*column-6;
    rect(l,roof,r,floor,[35,40,50]);
    rect(l+4,roof+4,r-4,floor-4,[130,80,95]);
  }
  // A raised shape with a paper gap between two fingers.
  rect(18,roof-12,22,roof+2,[26,17,43]);
  rect(26,roof-8,30,roof+2,[26,17,43]);
  return {state:{w,h,rgba,white,vertical:[],bodies:[]},rect,floor,roof,column};
}

for (const [w,h,count] of [[330,450,2],[420,555,3],[480,620,4]]) {
  const {state,floor,roof,column} = fixture(w,h,count);
  const cells = detector.masks(state);
  assert.equal(cells.length,count);
  for(let i=0; i<count; i++) {
    const mask=cells[i].mask, x=i*column+column/2|0;
    assert.equal(mask[(roof+15)*w+x],1);
    assert.equal(mask[(floor+3)*w+x],0);
    for(let j=0; j<count; j++) if(i!==j)
      assert.equal(mask[(roof+15)*w+Math.floor((j+.5)*column)],0);
  }
  assert.equal(cells[0].mask[(roof-6)*w+19],1);
  assert.equal(cells[0].mask[(roof-6)*w+24],0);
}

const noSeam=fixture(330,450,3);
noSeam.rect(0,noSeam.floor-6,330,450,[35,40,50]);
assert.equal(detector.masks(noSeam.state).length,0,'open floor must defer');
assert.equal(detector.masks(fixture(330,450,1).state).length,0,'single full-page scene');
console.log('Passed paper-row sizes, separation, protrusions, open floors, and single-scene controls.');
