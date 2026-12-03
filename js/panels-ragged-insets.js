// A continuous background can run behind a row of irregular panels and an
// opposing inset. Both page margins must independently establish that layout.
const PanelRaggedInsets = (() => {
  'use strict';

  function upperBand(paper, w, h) {
    const band = PanelPaperRow.stableBand(paper,w,h);
    if (!band) return null;
    let last = band.end-1, edges = band.edges;
    for (let y=band.end; y<h*.65 && y-last<h*.05; y++) {
      const row = PanelPaperRow.rowSpans(paper,w,y);
      if (row?.length === edges.length && row.every(([l,r],i) =>
          Math.abs(l-band.edges[i][0]) < w*.045 && Math.abs(r-band.edges[i][1]) < w*.045)) {
        last=y;
        edges=row;
      }
    }
    // The first contact with background art can spread along a sloping
    // paper edge before it closes a gutter. Anchor the sides in clear paper.
    for (let y=last-Math.ceil(h*.009); y>=band.start; y--) {
      const row=PanelPaperRow.rowSpans(paper,w,y);
      if (row?.length===edges.length && row.every(([l,r],i)=>
          Math.abs(l-edges[i][0])<w*.04 && Math.abs(r-edges[i][1])<w*.04))
        return {...band,end:last+1,anchor:y,contact:row};
    }
    return null;
  }

  function lowerBand(paper,w,h) {
    let first=-1, last=null;
    for (let d=0; d<h*.3; d++) {
      const base=(h-1-d)*w;
      const spans=[];
      for (let x=0; x<w;) {
        if (paper[base+x]) { x++; continue; }
        const l=x++;
        while (x<w && !paper[base+x]) x++;
        if (x-l >= .45*w && l>1 && x<w-1) spans.push([l,x]);
      }
      const edge=spans[0];
      if (!edge || !last || edge.some((v,i)=>Math.abs(v-last[i])>w*.02)) {
        if (first>=0 && d-first>=h*.045) return {start:first,end:d,edges:[last]};
        first=edge ? d : -1;
      }
      last=edge;
    }
    return null;
  }

  function pixelState({rgba,w,h}) {
    const color=new Uint8Array(w*h), value=new Uint8Array(w*h);
    for (let i=0;i<color.length;i++) {
      const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2];
      color[i]=Math.floor(r/48)*36 + Math.floor(g/48)*6 + Math.floor(b/48);
      value[i]=Math.max(r,g,b);
    }
    function contrast(i,j) {
      return Math.max(Math.abs(rgba[4*i]-rgba[4*j]),Math.abs(rgba[4*i+1]-rgba[4*j+1]),
                      Math.abs(rgba[4*i+2]-rgba[4*j+2]));
    }
    function strength(i,step) {
      return Math.min(120,contrast(i,i+step)) + .28*Math.min(120,contrast(i-2*step,i+3*step))
        + .32*Math.min(140,Math.max(0,value[i+step]-value[i]));
    }
    return {w,h,color,strength};
  }

  // In small strips along the proposed rim, measure how much the palette
  // changes across it. Strong ink inside the same picture is insufficient.
  function locateRim(s,orient,l,r,lo,hi) {
    const levels=[],step=orient*s.w;
    const hist=new Int16Array(216);
    for (let y=lo; y<=hi; y++) {
      const offset=(orient===1 ? y : s.h-1-y)*s.w;
      let difference=0,blocks=0,power=0,support=0,count=0;
      for (let x=l+3; x<r-14; x+=18) {
        hist.fill(0);
        for (let t=x; t<x+16; t+=2) for (let d=3; d<=13; d+=2) {
          hist[s.color[offset+t-d*step]]++;
          hist[s.color[offset+t+d*step]]--;
        }
        let unmatched=0;
        for (const delta of hist) unmatched+=Math.abs(delta);
        difference+=unmatched/96;
        blocks++;
      }
      for (let x=l+3; x<r-3; x+=2) {
        let peak=0;
        for (let d=-3;d<=3;d++) peak=Math.max(peak,s.strength(offset+x+d*step,step));
        power+=Math.min(140,peak);
        support+=peak>70;
        count++;
      }
      if (blocks && count && support/count>=.77 && difference/blocks>=.63)
        levels.push({y, score:power/count*difference/blocks});
    }
    levels.sort((a,b)=>b.score-a.score);
    const best=levels[0];
    if (!best || best.score<85 || levels.some(q=>Math.abs(q.y-best.y)>12 && q.score>best.score*.88))
      return null;
    return best.y;
  }

  // Trace the printing between the two measured regions with bounded slope.
  // The same path finder follows each rim and its two short exposed sides.
  function trace(start,end,center,radius,limit,weight,anchor=false) {
    const lo=Math.max(3,center-radius),hi=Math.min(limit-4,center+radius);
    if (lo>hi || end<=start) return null;
    const n=hi-lo+1,back=new Uint8Array((end-start)*n);
    let prev=new Float32Array(n);
    if (anchor) for (let k=0;k<n;k++) prev[k]=-80*Math.abs(lo+k-center);
    for (let t=start; t<end; t++) {
      const next=new Float32Array(n);
      for (let k=0;k<n;k++) {
        let best=k;
        for (let j=Math.max(0,k-3);j<=Math.min(n-1,k+3);j++)
          if (prev[j]-16*Math.abs(j-k)>prev[best]-16*Math.abs(best-k)) best=j;
        next[k]=prev[best]-16*Math.abs(k-best)+weight(t,lo+k)-2.2*Math.abs(lo+k-center);
        back[(t-start)*n+k]=best;
      }
      prev=next;
    }
    let k=prev.indexOf(Math.max(...prev));
    const path=new Int16Array(end-start);
    for (let t=end-1;t>=start;t--) {
      path[t-start]=lo+k;
      k=back[(t-start)*n+k];
    }
    return path;
  }

  function shape(s,paper,orient,band,edge,rim,body,id) {
    const {w,h}=s;
    const contact=band.anchor ?? band.end-1, yAt=d=>orient===1 ? d : h-1-d;
    const sides=edge.map((x,i)=>{
      const dir=i ? 1 : -1, center=i ? x-1 : x;
      return trace(contact,rim+16,center,Math.ceil(w*.028),w,
        (d,p)=>s.strength(yAt(d)*w+p,dir),true);
    });
    if (sides.some(p=>!p)) return null;
    for (let k=0;k<sides.length;k++) {
      let supported=0;
      for (let d=contact;d<rim;d++) {
        const at=yAt(d)*w+sides[k][d-contact];
        if (s.strength(at,k ? 1 : -1)>35) supported++;
      }
      if (supported < .72*(rim-contact)) return null;
    }
    const l=Math.min(...sides[0]),r=Math.max(...sides[1])+1,step=orient*w;
    const floor=trace(l,r,rim,Math.min(12,Math.ceil(h*.015)),h,
      (x,d)=>s.strength(yAt(d)*w+x,step));
    if (!floor) return null;
    let supported=0;
    for (let x=l;x<r;x++)
      if (s.strength(yAt(floor[x-l])*w+x,step)>40) supported++;
    if (supported < .72*(r-l)) return null;
    const mask=new Uint8Array(w*h);
    for (let d=0;d<=contact;d++) {
      const offset=yAt(d)*w;
      for (let x=0;x<w;x++) if (body.ids[offset+x]===id) mask[offset+x]=1;
    }
    for (let d=contact+1;d<=Math.max(...floor);d++) {
      const offset=yAt(d)*w;
      for (let x=sides[0][d-contact];x<=sides[1][d-contact];x++)
        if (d<=floor[x-l] && !paper[offset+x]) mask[offset+x]=1;
    }
    return mask;
  }

  function marginShapes(s,paper,orient,band,edges,rims) {
    const {w,h}=s, last=band.anchor ?? band.end-1, offset=(orient===1 ? last : h-1-last)*w;
    const material=paper.map((v,i)=>+(!v && (orient===1 ? i<offset+w : i>=offset)));
    const body=PanelFirmEnclosureGroups.components(material,w,h);
    const ids=edges.map(([l,r])=>body.ids[offset+((l+r)>>1)]);
    if (ids.includes(0) || new Set(ids).size!==ids.length) return [];
    return edges.map((e,i)=>shape(s,paper,orient,band,e,rims[i],body,ids[i]));
  }

  function masks(state) {
    const {w,h}=state;
    const upperPaper=PanelPaperRow.outsidePaper(state),top=upperBand(upperPaper,w,h);
    if (!top) return [];
    const lowerPaper=PanelPaperRow.outsidePaper(state,true),bottom=lowerBand(lowerPaper,w,h);
    if (!bottom) return [];
    const anchors=top.edges.map(([l,r])=>PanelPaperRow.measureFloor(state,top,l,r))
      .filter(Boolean).map(f=>f.y+f.rise/2).sort((a,b)=>a-b);
    if (anchors.length<2 || anchors.at(-1)-anchors[0]>h*.022) return [];
    const s=pixelState(state),mid=Math.round((anchors[0]+anchors.at(-1))/2),radius=Math.ceil(h*.022);
    const rims=top.contact.map(([l,r])=>locateRim(s,1,l,r,Math.max(top.end+4,mid-radius),Math.min(h-16,mid+radius)));
    const [l,r]=bottom.edges[0];
    const low=locateRim(s,-1,l,r,bottom.end+4,Math.min(h-16,bottom.end+Math.ceil((bottom.end-bottom.start)*1.65)));
    if (low===null || rims.some(y=>y===null) || Math.max(...rims)-Math.min(...rims)>h*.025 ||
        h-low-Math.max(...rims)<h*.18) return [];
    const upper=marginShapes(s,upperPaper,1,top,top.contact,rims);
    const lower=marginShapes(s,lowerPaper,-1,bottom,bottom.edges,[low]);
    if (upper.length!==rims.length || lower.length!==1 || [...upper,...lower].some(m=>!m)) return [];
    const free=new Uint8Array(w*h);
    for (let i=0;i<free.length;i++) free[i]=+(!upperPaper[i] && !lowerPaper[i] && !lower[0][i]);
    for (const mask of upper) for (let i=0;i<free.length;i++) if (mask[i]) free[i]=0;
    const cc=PanelFirmEnclosureGroups.components(free,w,h);
    const large=cc.items.filter(c=>c.pixels>w*h*.025);
    if (large.length!==1 || large[0].pixels<w*h*.18 || large[0].box[0]>1 || large[0].box[2]<w-1) return [];
    const host=Uint8Array.from(cc.ids,label=>+(label===large[0].id));
    return [...upper.map(mask=>({role:'ragged-paper-inset',mask})),
      {role:'ragged-inset-host',mask:host},{role:'ragged-paper-inset',mask:lower[0]}];
  }
  return {masks};
})();
