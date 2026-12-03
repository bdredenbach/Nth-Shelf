// Separate full-bleed scenes only when a divider reaches both page edges
// behind an already verified inset. The foreground panels own their pixels.
const PanelBleedDivider = (() => {
  'use strict';

  function difference(a, i, j) {
    return Math.max(Math.abs(a[4*i]-a[4*j]), Math.abs(a[4*i+1]-a[4*j+1]),
                    Math.abs(a[4*i+2]-a[4*j+2]));
  }

  function edgeMap({w,h,rgba}, lo, hi) {
    const edge = new Float32Array(w*h);
    for (let y = lo; y <= hi; y++) {
      for (let x = 0; x < w; x++) {
        const i = y*w+x;
        const across = difference(rgba,i,i+w);
        const wide = difference(rgba,i-w,i+2*w);
        const along = difference(rgba,i-(x>0),i+(x<w-1));
        edge[i] = Math.max(0,Math.min(across,110) + .38*Math.min(wide,110) - .35*Math.min(along,110));
      }
    }
    return edge;
  }

  function marginRims(edge, w, fromRight, width, top, bottom) {
    const peaks = [];
    for (let y=top; y<=bottom; y++) {
      let strongest = 0;
      for (let slope=-.18; slope<=.181; slope+=.03) {
        const margin=Math.min(width,Math.max(4,Math.round(width*.15)));
        let sum=0, supported=0, outerSupport=0;
        for (let d=0; d<width; d++) {
          const x=fromRight ? w-1-d : d;
          const strength=edge[(y+Math.round(d*slope))*w+x];
          sum+=strength;
          if (strength>=35) {supported++; if (d<margin) outerSupport++;}
        }
        if (outerSupport>=margin*.6 && supported>=width*.65) strongest=Math.max(strongest,sum/width);
      }
      if (strongest>=65) peaks.push({y,score:strongest});
    }
    const distinct=[];
    for (const peak of peaks.sort((a,b)=>b.score-a.score)) {
      if (distinct.every(p=>Math.abs(p.y-peak.y)>5)) distinct.push(peak);
    }
    return distinct;
  }

  // Fit a gently varying line between the two observed margins. Evidence
  // inside the overlaid panel has zero weight. A path can cross quiet ink
  // without chasing a diagonal stroke into either scene.
  function fit(edge,inset,w,left,right) {
    const stride=Math.max(4,Math.round(w*.014));
    const radius=Math.max(4,Math.round(w*.027)), states=2*radius+1;
    const xs=[];
    for (let x=0; x<w-1; x+=stride) xs.push(x);
    xs.push(w-1);
    const centers=xs.map(x=>Math.round(left+(right-left)*x/(w-1)));
    const back=new Int16Array(xs.length*states);
    let prev=new Float64Array(states).fill(-Infinity);
    prev[radius]=0;
    for (let k=1;k<xs.length;k++) {
      const next=new Float64Array(states).fill(-Infinity);
      const drift=centers[k]-centers[k-1];
      for (let s=0;s<states;s++) {
        const y=centers[k]+s-radius;
        let evidence=0;
        for (let x=xs[k-1]+1;x<=xs[k];x++)
          if (!inset[y*w+x]) evidence+=edge[y*w+x];
        for (let j=Math.max(0,s+drift-1);j<=Math.min(states-1,s+drift+1);j++) {
          const score=prev[j]-35*Math.abs(s-j);
          if (score>next[s]) {next[s]=score;back[k*states+s]=j;}
        }
        next[s]+=.45*evidence-.4*Math.abs(s-radius)*(xs[k]-xs[k-1]);
      }
      prev=next;
    }
    if (!Number.isFinite(prev[radius])) return null;
    const line=new Int16Array(w);
    let s=radius;
    for (let k=xs.length-1;k>0;k--) {
      const y1=centers[k]+s-radius;
      s=back[k*states+s];
      const y0=centers[k-1]+s-radius;
      for (let x=xs[k-1];x<=xs[k];x++)
        line[x]=Math.round(y0+(y1-y0)*(x-xs[k-1])/(xs[k]-xs[k-1]));
    }
    return line;
  }

  function captionBoxes({w,h,rgba},lo,hi) {
    // Find bright colored text plates in the divider band. Artwork touching
    // the band limits cannot establish a complete caption.
    const rows=hi-lo+1, pixels=w*rows;
    // Keep similarly bright but differently colored background art from
    // connecting a caption to the scene across its edge.
    const families=new Map();
    for (let k=0;k<pixels;k++) {
      const i=4*(lo*w+k), r=rgba[i],g=rgba[i+1],b=rgba[i+2];
      const high=Math.max(r,g,b), low=Math.min(r,g,b);
      if (high<=188 || high-low<=55 || r+g+b-high-low<=124) continue;
      const key=low===b ? 0 : low===g ? 1 : 2;
      if (!families.has(key)) families.set(key,new Uint8Array(pixels));
      families.get(key)[k]=1;
    }
    const boxes=[];
    for (const hot of families.values()) {
      collectTextPlates(hot,w,rows,rgba,lo,boxes);
    }
    return boxes;
  }

  function collectTextPlates(hot,w,rows,rgba,lo,boxes) {
    for (const item of PanelFirmEnclosureGroups.components(hot,w,rows).items) {
      const [l,t,r,b]=item.box, width=r-l,height=b-t, area=width*height;
      if (t===0 || b===rows || width<.045*w || width>.46*w ||
          height<10 || width/height<1.4 || width/height>9 || item.pixels<.5*area) continue;
      const ink=new Uint8Array(area);
      for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
        const i=4*((lo+t+y)*w+l+x);
        ink[y*width+x]=Math.max(rgba[i],rgba[i+1],rgba[i+2])<95;
      }
      const letters=PanelFirmEnclosureGroups.components(ink,width,height).items
        .filter(c=>c.pixels>=3 && c.pixels<area*.08);
      if (letters.length<6) continue;
      // Include a separate printed rim across a narrow gap around the plate.
      const collar=Math.max(2,Math.round(w*.009));
      const side=(start,sign,limit,pixel,span)=>{
        let last=start;
        for (let step=1;step<=collar;step++) {
          const pos=start+sign*step;
          if (pos<0 || pos>=limit) break;
          let count=0;
          for (let d=0;d<span;d++) count+=hot[pixel(pos,d)];
          if (count>=.45*span) last=pos;
        }
        return Math.max(0,Math.min(limit-1,last+sign));
      };
      const top=side(t,-1,rows,(p,d)=>p*w+l+d,width);
      const bottom=side(b-1,1,rows,(p,d)=>p*w+l+d,width);
      const left=side(l,-1,w,(p,d)=>(t+d)*w+p,height);
      const right=side(r-1,1,w,(p,d)=>(t+d)*w+p,height);
      boxes.push([left,lo+top,right+1,lo+bottom+1]);
    }
  }

  function protectCaptions(line, boxes) {
    for (const [l,t,r,b] of boxes) {
      let above=0;
      for (let x=l;x<r;x++) above+=Math.max(0,Math.min(b,line[x]+1)-t);
      const fraction=above/((r-l)*(b-t));
      if (fraction===0 || fraction===1) continue;
      if (fraction>.20 && fraction<.80) return false;
      for (let x=l;x<r;x++)
        line[x]=fraction>=.80 ? Math.max(line[x],b-1) : Math.min(line[x],t-1);
    }
    // Conflicting caption claims invalidate this separator.
    return boxes.every(([l,t,r,b])=>{
      let above=true,below=true;
      for (let x=l;x<r;x++) {above=above && line[x]>=b-1;below=below && line[x]<t;}
      return above || below;
    });
  }

  function supported(edge,inset,line,boxes,w) {
    let visible=0,strong=0,unseen=0,maxUnseen=0;
    for (let x=0;x<w;x++) {
      const y=line[x],i=y*w+x;
      if (inset[i] || boxes.some(([l,t,r,b])=>x>=l&&x<r&&y>=t-2&&y<=b+2)) {
        unseen=0;
        continue;
      }
      visible++;
      const value=Math.max(edge[i-w],edge[i],edge[i+w]);
      if (value>=32) {strong++;unseen=0;}
      else maxUnseen=Math.max(maxUnseen,++unseen);
    }
    return visible>w*.37 && strong>=visible*.52 && maxUnseen<w*.16;
  }

  function connectedScene(mask,w,h) {
    const parts=PanelFirmEnclosureGroups.components(mask,w,h);
    const bySize=parts.items.sort((a,b)=>b.pixels-a.pixels);
    const main=bySize[0];
    if (!main || main.pixels<w*h*.12 || main.box[0]!==0 || main.box[2]!==w) return null;
    // Raster fringes beside foreground contours can survive as tiny islands.
    // A substantial detached region makes the background assignment ambiguous.
    const crumbs=bySize.slice(1);
    if (crumbs.some(c=>c.pixels>Math.max(20,w*h*.0001)) ||
        crumbs.reduce((sum,c)=>sum+c.pixels,0)>main.pixels*.002) return null;
    return Uint8Array.from(parts.ids,id=>+(id===main.id));
  }

  function scenes(state,inset,row,outside,band) {
    const {w,h}=state;
    const {box:[l,t,r,b]}=PanelFirmEnclosureGroups.components(inset,w,h).items
      .reduce((a,c)=>c.pixels>a.pixels?c:a,{pixels:0,box:[0,0,0,0]});
    const width=Math.floor(.12*w), leftWidth=Math.min(width,l-2),rightWidth=Math.min(width,w-r-2);
    if (Math.min(leftWidth,rightWidth)<Math.max(8,w*.017)) return [];
    const radius=Math.max(4,Math.round(w*.027));
    const pad=radius+Math.ceil(width*.18)+3;
    const top=Math.max(pad+2,t+5), bottom=Math.min(h-pad-3,b-6);
    if (bottom<=top) return [];
    const edge=edgeMap(state,top-pad,bottom+pad);
    const left=marginRims(edge,w,false,leftWidth,top,bottom);
    const right=marginRims(edge,w,true,rightWidth,top,bottom);
    if (left.length*right.length>120) return [];
    const candidates=[];
    let attempts=0;
    for (const a of left) for (const z of right) {
      if (Math.abs(a.y-z.y)>w*.025) continue;
      if (++attempts>12) return [];
      const line=fit(edge,inset,w,a.y,z.y);
      if (!line) continue;
      const boxes=captionBoxes(state,Math.max(0,Math.min(a.y,z.y)-Math.ceil(h*.11)),
                                      Math.min(h-1,Math.max(a.y,z.y)+Math.ceil(h*.11)));
      if (protectCaptions(line,boxes) && supported(edge,inset,line,boxes,w)) candidates.push(line);
      if (candidates.length>1) return [];
    }
    if (candidates.length!==1) return [];
    const line=candidates[0], upper=new Uint8Array(w*h),lower=new Uint8Array(w*h);
    const start=Math.floor((band.start+band.end)/2);
    for (let x=0;x<w;x++) {
      // The host art behind a foreground panel is hidden. Begin at the last
      // visible foreground pixel in this column, or at the exposed backdrop.
      let first=start;
      for (let y=start;y<band.end+Math.ceil(.15*h) && y<h;y++) {
        const i=y*w+x;
        if (row.some(mask=>mask[i])) first=y+1;
      }
      for (let y=first;y<h;y++) {
        const i=y*w+x;
        if (inset[i] || (y<band.end+.15*h && outside[i])) continue;
        (y<=line[x]?upper:lower)[i]=1;
      }
    }
    const hosts=[upper,lower].map(mask=>connectedScene(mask,w,h));
    return hosts.every(Boolean) ? hosts.map(mask=>({role:'full-bleed-scene',mask})) : [];
  }
  return {scenes};
})();
