/* Source-replayed matte cells may omit a closed speech body in the gutter.
 * Two stable tail witnesses assign its indivisible body; context groups do
 * not vote as individual scene owners. Original hit geometry is retained. */
const PanelMatteTailSpeech=(()=>{
 'use strict';const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),states=new WeakMap();
 function eligible(owners){return Array.isArray(owners)&&owners.length>=3&&owners.length<=13&&owners.every(p=>[1,4].includes(p?._matteCellProof?.version)&&PanelMatteCells.validPanel(p)||p?._structuralGridProof?.version===64&&typeof PanelDialogueRowGroups!=='undefined'&&PanelDialogueRowGroups.validPanel(p));}
 function analyzeRGBA(a,w,h,owners){
  if(!eligible(owners)||a?.length!==w*h*4)return[];
  const cells=owners.filter(p=>p._matteCellProof),fresh=PanelMatteCells.repairWhiteBodiesRGBA(a,w,h,PanelMatteCells.analyzeRGBA(a,w,h));
  if(cells.length<3||cells.length!==fresh.length||cells.some(p=>!fresh.some(q=>same(p,q))))return[];
  const masks=cells.map(p=>PanelCropRepair.raster(p._contours,w,h));
  for(let i=3;i<a.length;i+=4)if(a[i]!==255)return[];
  const white=t=>Uint8Array.from({length:w*h},(_,i)=>+(Math.min(a[4*i],a[4*i+1],a[4*i+2])>t&&Math.max(a[4*i],a[4*i+1],a[4*i+2])-Math.min(a[4*i],a[4*i+1],a[4*i+2])<40)),sets=[190,210].map(t=>PanelColoredRims.whiteBodies(white(t),w,h)?.items||[]),out=[];
  const near=(A,B)=>A.every(i=>B.some(j=>Math.abs(i%w-j%w)<=3&&Math.abs((i/w|0)-(j/w|0))<=3));
  for(const b of sets[0]){const n=b.indices.length,[x,y,X,Y]=b.box;if(n<500||n>w*h*.04||x<5||y<5||X>w-5||Y>h-5)continue;
   const m=new Uint8Array(w*h);for(const i of b.indices)m[i]=1;
   if(sets[1].filter(c=>c.box.every((v,k)=>Math.abs(v-b.box[k])<=1)&&Math.abs(c.indices.length-n)<=n*.01&&c.indices.reduce((s,i)=>s+m[i],0)>=n*.99).length!==1)continue;
   const tails=[4,6].map(r=>PanelGradientResidualGroups.speechTail(m,w,h,b.box,r));if(tails.some(t=>!t||t.length>Math.min(w,h)*.12||t.pixels>n*.08)||!near(tails[0].tips,tails[1].tips)||!near(tails[1].tips,tails[0].tips))continue;
   const choices=cells.map((_,k)=>k).filter(k=>tails.every(t=>t.tips.every(i=>masks[k][i]&&!masks.some((q,j)=>j!==k&&q[i]))));if(choices.length!==1)continue;
   const owner=choices[0],hits=masks.map(m=>b.indices.reduce((s,i)=>s+m[i],0)),foreign=hits.reduce((s,v,k)=>s+(k===owner?0:v),0);
   if(hits[owner]<n*.15||hits[owner]>n*.80||foreign>n*.10||hits.filter((v,k)=>k!==owner&&v>0).length>1)continue;
   const ink=new Uint8Array(w*h);let dark=0;for(const i of b.indices)if(Math.max(a[4*i],a[4*i+1],a[4*i+2])<100){dark++;ink[i]=1;}
   if(dark<n*.05||dark>n*.35||PanelEmptyEnclosureGroups.components(ink,w,h).items.filter(c=>c.pixels>=3&&c.pixels<n*.08).length<8)continue;
   out.push({owner:cells[owner],foreign:cells.filter((_,k)=>k!==owner&&hits[k]>0),indices:b.indices});
  }return out;
 }
 function state(r,img){const owners=r.currentPanels;if(!img||!eligible(owners))return null;let s=states.get(r);if(s?.owners===owners&&s.img===img)return s;
  const v=owners.find(p=>p._matteCellProof)._matteCellProof,w=v.analysisWidth,h=v.analysisHeight;s={owners,cells:owners.filter(p=>p._matteCellProof),img,w,h,bodies:[],extended:new WeakSet()};states.set(r,s);
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<250||h<350||w>900||h>900)return s;
  const c=document.createElement('canvas');try{const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height;if(!W||!H||W*H>24000000)return s;c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);s.bodies=analyzeRGBA(PanelMatteCells.sampleBilinearRGBA(g.getImageData(0,0,W,H).data,W,H,w,h),w,h,owners);}catch(_){/* Keep the established source crop. */}finally{c.width=c.height=1;}return s;
 }
 function repairDisplay(r,p,before){const s=state(r,r.getPanelImageContext()?.img);if(!s||!before||!s.bodies.some(b=>b.owner===p||b.foreign.includes(p)))return before;const m=PanelCropRepair.raster(before,s.w,s.h);for(const b of s.bodies)if(b.owner===p||b.foreign.includes(p)){for(const i of b.indices)m[i]=+(b.owner===p);if(b.owner===p)s.extended.add(p);}const rings=PanelMatteCells.tracePixelContours(m,s.w,s.h,1);return rings?.map(q=>q.map(([x,y])=>({x:x/s.w,y:y/s.h})))||before;}
 function extendsDisplay(r,p,img){const s=states.get(r);return !!(s&&s.img===img&&s.extended.has(p)&&eligible(r.currentPanels)&&s.cells.length===r.currentPanels.filter(q=>q._matteCellProof).length&&s.cells.every(q=>r.currentPanels.includes(q)));}
 return{eligible,analyzeRGBA,repairDisplay,extendsDisplay};
})();
if(typeof module!=='undefined')module.exports=PanelMatteTailSpeech;
