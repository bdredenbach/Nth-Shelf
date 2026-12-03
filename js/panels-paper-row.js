// An inset row can share its lower boundary with full-bleed art. Trace the
// paper connected to the top margin, then verify a separate floor per panel.
const PanelPaperRow = (() => {
  'use strict';

  function outsidePaper({white, w, h}, fromBottom = false) {
    const outside = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let tail = 0;
    function add(i) {
      if (white[i] && !outside[i]) {
        outside[i] = 1;
        queue[tail++] = i;
      }
    }
    const offset = fromBottom ? (h-1)*w : 0;
    for (let x = 0; x < w; x++) add(offset + x);
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % w;
      if (x > 0) add(i - 1);
      if (x + 1 < w) add(i + 1);
      if (i >= w) add(i - w);
      if (i + w < outside.length) add(i + w);
    }
    return outside;
  }

  function rowSpans(outside, w, y) {
    const spans = [];
    const offset = y * w;
    for (let x = 0; x < w;) {
      if (outside[offset + x]) { x++; continue; }
      const left = x++;
      while (x < w && !outside[offset + x]) x++;
      if (x - left >= w * .10) spans.push([left, x]);
    }
    if (spans.length < 2 || spans.length > 6 || spans[0][0] < 2 ||
        spans.at(-1)[1] > w - 2) return null;
    const covered = spans.reduce((sum, [l, r]) => sum + r - l, 0);
    return covered >= .65 * w && spans.every(([l], i) =>
      !i || l - spans[i - 1][1] >= Math.max(3, w * .008)) ? spans : null;
  }

  function stableBand(outside, w, h) {
    let active = null, best = null;
    const tolerance = Math.max(3, Math.round(w * .012));
    for (let y = 0; y < h * .5; y++) {
      const spans = rowSpans(outside, w, y);
      if (!spans) { active = null; continue; }
      const matches = active && spans.length === active.first.length &&
        spans.every(([l, r], i) => Math.abs(l - active.first[i][0]) <= tolerance &&
                                    Math.abs(r - active.first[i][1]) <= tolerance);
      if (!matches) active = {start: y, first: spans, rows: []};
      active.rows.push(spans);
      if (!best || active.rows.length > best.rows.length) best = active;
    }
    if (!best || best.rows.length < h * .08 || best.start > h * .20) return null;
    const median = a => a.sort((x, y) => x - y)[a.length >> 1];
    const edges = best.first.map((_, i) =>
      [0, 1].map(k => median(best.rows.map(row => row[i][k]))));
    return {start: best.start, end: best.start + best.rows.length, edges};
  }

  function contrast(a, i, j) {
    i *= 4; j *= 4;
    return Math.max(Math.abs(a[i] - a[j]), Math.abs(a[i + 1] - a[j + 1]),
                    Math.abs(a[i + 2] - a[j + 2]));
  }

  function floorAt(floor, x, l, r) {
    return floor.y + Math.round((x - l) * floor.rise / (r - l));
  }

  function measureFloor({rgba, w, h}, band, l, r) {
    const tilt = Math.ceil((r - l) * .035);
    const limit = Math.min(h - 3, band.end + Math.ceil((band.end - band.start) * .45));
    let best = null;
    for (let y = Math.max(3, band.end - 3); y < limit; y++) {
      for (let rise = -tilt; rise <= tilt; rise++) {
        const floor = {y, rise};
        let total = 0, support = 0, innerInk = 0, count = 0;
        for (let x = l + 3; x < r - 3; x++) {
          const at = floorAt(floor, x, l, r) * w + x;
          const edge = Math.max(contrast(rgba, at, at + w), contrast(rgba, at - w, at));
          total += Math.min(100, edge) + .3 * Math.min(100, contrast(rgba, at - 2*w, at + w));
          if (edge > 25) support++;
          // A floor has a printed lip on the panel side. A transition
          // into dark background alone does not establish a panel border.
          const inner = 4*(at-2*w);
          if (Math.max(rgba[inner],rgba[inner+1],rgba[inner+2]) < 85) innerInk++;
          count++;
        }
        const score = total / count;
        if (support >= .70 * count && innerInk >= .35 * count && score > 48 && (!best || score > best.score))
          best = {y, rise, score};
      }
    }
    return best;
  }

  // Follow small variations in the printed rim so the adjacent scene does
  // not leak through at a wavy or antialiased border.
  function followFloor({rgba, w}, floor, l, r) {
    const radius = 4, width = 2 * radius + 1;
    const back = new Int8Array((r - l) * width);
    let previous = new Float32Array(width);
    for (let x = l; x < r; x++) {
      const next = new Float32Array(width);
      for (let k = 0; k < width; k++) {
        const y = floorAt(floor, x, l, r) + k - radius;
        const at = y * w + x;
        let best = k;
        for (let j = Math.max(0, k-1); j <= Math.min(width-1, k+1); j++)
          if (previous[j] - 12 * Math.abs(j-k) > previous[best] - 12 * Math.abs(best-k)) best = j;
        const ink = Math.max(rgba[4*at], rgba[4*at+1], rgba[4*at+2]);
        next[k] = previous[best] - 12 * Math.abs(best-k) - 3 * Math.abs(k-radius)
          + Math.min(110, contrast(rgba, at, at+w)) - .25 * ink;
        back[(x-l)*width+k] = best;
      }
      previous = next;
    }
    let k = previous.indexOf(Math.max(...previous));
    const path = new Int16Array(r-l);
    for (let x = r-1; x >= l; x--) {
      path[x-l] = floorAt(floor, x, l, r) + k - radius;
      k = back[(x-l)*width+k];
    }
    return path;
  }

  function extract(state, outside, band, floors, i) {
    const {w, h} = state, [l, r] = band.edges[i];
    const left = i ? (band.edges[i-1][1] + l) >> 1 : 0;
    const right = i+1 < floors.length ? (r + band.edges[i+1][0]) >> 1 : w;
    const mask = new Uint8Array(w * h);
    const middle = (band.start + band.end) >> 1;
    // Above the shared bleed, the exterior paper outlines protruding artwork
    // and excludes the open spaces between protrusions.
    const path = followFloor(state, floors[i], l, r);
    for (let x = left; x < right; x++) {
      const bottom = path[Math.max(0, Math.min(r-l-1, x-l))];
      for (let y = 0; y <= bottom; y++) {
        if (y > middle && (x < l || x >= r)) continue;
        const at = y*w + x;
        if (!outside[at]) mask[at] = 1;
      }
    }
    // A foreground island detached from the row can be unrelated artwork.
    // Accept only connected material belonging to the body of this panel.
    const cc = PanelFirmEnclosureGroups.components(mask, w, h);
    const id = cc.ids[middle*w + ((l+r)>>1)];
    if (!id) return null;
    const body = cc.items.find(c => c.id === id);
    if (body.box[0] <= left || body.box[2] >= right || body.box[1] < 1 ||
        body.pixels < (r-l) * (band.end-band.start) * .8) return null;
    return cc.ids.map(label => +(label === id));
  }

  // A balloon can obscure part of an inset's side. The two vertical ink
  // tracks must still agree on where the panel begins and ends, and all four
  // rims must be independently visible in the source.
  function fitSide({rgba, w, h}, vertical, from, to, guess, search) {
    const length = to-from, tilt = Math.ceil(length * .035);
    const step = vertical ? 1 : w, limit = vertical ? w : h;
    let best = null;
    for (let start = guess-search; start <= guess+search; start++) {
      for (let rise = -tilt; rise <= tilt; rise++) {
        if (Math.min(start, start+rise) < 3 || Math.max(start, start+rise) >= limit-3) continue;
        let strength = 0, support = 0;
        for (let t = from+3; t < to-3; t+=2) {
          const pos = start + Math.round(rise*(t-from)/length);
          const at = vertical ? t*w+pos : pos*w+t;
          const wide = contrast(rgba, at-step, at+2*step);
          strength += Math.min(110, contrast(rgba, at, at+step)) + .32*Math.min(110, wide);
          if (wide >= 30) support++;
        }
        const count = Math.ceil((length-6)/2), score = strength/count;
        if (support/count >= .40 && score >= 35 && (!best || score > best.score))
          best = {start, rise, from, length, score, support: support/count};
      }
    }
    return best;
  }

  function lineAt(line, t) {
    return line.start + Math.round(line.rise * (t-line.from)/line.length);
  }

  function speechInset(state, first, second) {
    const {w, h} = state;
    const top = Math.round((first.lo+second.lo)/2);
    const bottom = Math.round((first.hi+second.hi)/2);
    const left = fitSide(state, true, top, bottom, first.p, 7);
    const right = fitSide(state, true, top, bottom, second.p, 7);
    const cap = fitSide(state, false, first.p, second.p, top, 7);
    const foot = fitSide(state, false, first.p, second.p, bottom,
      Math.ceil(Math.abs(first.hi-second.hi)/2)+7);
    const sides = [left,right,cap,foot];
    if (sides.some(s => !s) || sides.reduce((sum,s) => sum+s.support,0) < 2.75) return null;
    const mask = new Uint8Array(w*h);
    for (let y = Math.max(0, Math.min(cap.start, cap.start+cap.rise)-2);
         y <= Math.min(h-1, Math.max(foot.start, foot.start+foot.rise)+2); y++) {
      for (let x = lineAt(left,y)+1; x <= lineAt(right,y); x++)
        if (y > lineAt(cap,x) && y <= lineAt(foot,x)) mask[y*w+x] = 1;
    }
    let attached = false;
    for (const b of state.bodies) {
      const inside = b.indices.reduce((sum,j) => sum+mask[j],0);
      if (!inside || inside === b.indices.length) continue;
      if (inside/b.indices.length < .10 || inside/b.indices.length > .90) continue;
      const body = new Uint8Array(w*h);
      for (const j of b.indices) body[j]=1;
      const tails = [4,6].map(radius => PanelGradientResidualGroups.speechTail(body,w,h,b.box,radius));
      if (!tails.every(t => t?.tips?.length && t.tips.every(j => mask[j]))) return null;
      for (const j of b.indices) mask[j]=1;
      attached = true;
    }
    return attached ? mask : null;
  }

  function findSpeechInset(state, below) {
    const {w,h} = state;
    const tracks = state.vertical.filter(t => t.lo > below &&
      t.hi-t.lo > .15*h && t.ridges >= .85*(t.hi-t.lo));
    const candidates = [];
    if (tracks.length > 48) return null;
    for (let i=0; i<tracks.length; i++) {
      const a=tracks[i], length=a.hi-a.lo;
      for (const b of tracks.slice(i+1)) {
        if (b.p-a.p < .12*w || b.p-a.p > .7*w ||
            Math.abs(a.lo-b.lo) > .025*length || Math.abs(a.hi-b.hi) > .07*length) continue;
        // Only inspect pairs with a speech body actually crossing a side.
        const hasCrossing = state.bodies.some(({box: [l,t,r,y]}) =>
          t > a.lo && y < a.hi && ((l < a.p && r > a.p) || (l < b.p && r > b.p)));
        if (!hasCrossing) continue;
        const mask = speechInset(state,a,b);
        if (mask) candidates.push(mask);
      }
    }
    return candidates.length === 1 ? candidates[0] : null;
  }

  function masks(state) {
    const {w, h} = state;
    const outside = outsidePaper(state);
    const band = stableBand(outside, w, h);
    if (!band) return [];
    const floors = band.edges.map(([l,r]) => measureFloor(state, band, l, r));
    if (floors.some(f => !f)) return [];
    const levels = floors.map(f => f.y + f.rise / 2);
    if (Math.max(...levels) - Math.min(...levels) > h * .018) return [];
    const result = floors.map((_, i) => extract(state, outside, band, floors, i));
    if (!result.every(Boolean)) return [];
    const inset = findSpeechInset(state, Math.max(...levels));
    const cells = result.map(mask => ({role: 'paper-row-inset', mask}));
    if (inset) {
      cells.push({role: 'overlaid-speech-inset', mask: inset});
      if (typeof PanelBleedDivider !== 'undefined')
        cells.push(...PanelBleedDivider.scenes(state,inset,result,outside,band));
    }
    return cells;
  }

  return {masks, outsidePaper, rowSpans, stableBand, measureFloor};
})();
