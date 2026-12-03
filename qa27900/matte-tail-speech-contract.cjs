'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const scripts=[...fs.readFileSync(root+'/index.html','utf8').matchAll(/src="(js\/(?:panels|panel-map|terminal)[^"]+\.js)"/g)].map(m=>m[1]).filter(p=>!p.endsWith('-bootstrap.js'));
const {PanelMatteCells:M,PanelMatteTailSpeech:S}=new Function('document','Image','window',scripts.map(p=>fs.readFileSync(root+'/'+p,'utf8')).join('\n')+';return {PanelMatteCells,PanelMatteTailSpeech};')({},class{},{});
const w=300,h=500,a=new Uint8ClampedArray(w*h*4);a.fill(255);
// Four textured paper-separated cells. No speech or labels are encoded.
for(let k=0;k<4;k++)for(let y=15+k*120;y<115+k*120;y++)for(let x=12;x<288;x++){
 const i=4*(y*w+x),light=((x/8|0)+(y/8|0))%2;a.set(light?[175,110,80,255]:[25,60,95,255],i);
}
const cells=M.repairWhiteBodiesRGBA(a,w,h,M.analyzeRGBA(a,w,h));assert.equal(cells.length,4);assert(S.eligible(cells));
const prior=JSON.stringify(cells);assert.equal(S.analyzeRGBA(a,w,h,cells).length,0,'Textured art acquired a speech owner');
const bad=JSON.parse(prior);bad[0].x+=.001;assert(!S.eligible(bad),'Tampered geometry admitted');
assert.equal(S.analyzeRGBA(a,w,h,cells.slice(1)).length,0,'Partial owner bank admitted');
const transparent=a.slice();transparent[3]=0;assert.equal(S.analyzeRGBA(transparent,w,h,cells).length,0,'Transparent source admitted');
const other=a.slice();other[4*(30*w+30)]=255;assert.equal(S.analyzeRGBA(other,w,h,cells).length,0,'Stale source proof admitted');
assert.equal(S.analyzeRGBA(new Uint8ClampedArray(10),w,h,cells).length,0);
assert.equal(S.eligible([...cells,{_structuralGridProof:{version:64}}]),false,'Unvalidated context group admitted');
assert.equal(JSON.stringify(cells),prior,'Source owners mutated');
const before=cells[0]._contours,r={currentPanels:[],getPanelImageContext:()=>({img:{}})};
assert.equal(S.repairDisplay(r,cells[0],before),before,'Unrelated reader context changed');assert.equal(S.extendsDisplay(r,cells[0],{}),false);
console.log('Passed: source replay, missing/tampered owners, transparency, context-group validation, artwork abstention and immutable geometry. Original-source positive/tail-disagreement controls are private.');
