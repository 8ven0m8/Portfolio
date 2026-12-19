// Builds data/world-map.json: country outlines as ready-to-use SVG paths (Natural Earth projection, 1000 px wide), keyed by ISO 3166-1 alpha-2.
// Source data: Natural Earth (public domain) via the "world-atlas" npm package (countries-110m.json, ISC licence for the package, data is public domain).
// The page (js/mod.js) loads the finished JSON itself: no CDN, no map library, no topojson at run time. Antarctica is left out (nobody visits from there).
//
//   mkdir /tmp/map && cd /tmp/map && npm init -y && npm i world-atlas topojson-client i18n-iso-countries
//   node /path/to/repo/tools/build-world-map.mjs /path/to/repo/data/world-map.json
import fs from "fs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { feature } = require("topojson-client");
const iso = require("i18n-iso-countries");
const topo = JSON.parse(fs.readFileSync(require.resolve("world-atlas/countries-110m.json"), "utf8"));
const out = process.argv[2] || "world-map.json";

const R = Math.PI / 180;
function project([lon, lat]) {                       // Natural Earth projection (Savric et al. 2015)
  const l = lon * R, p = lat * R, p2 = p * p, p4 = p2 * p2;
  return [l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
          -p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))];
}
// Sutherland-Hodgman clip of a ring to -180 <= lon <= 180 (points added on the edge are interpolated)
function clipLon(ring) {
  const cut = (pts, inside, edge) => {
    const o = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ai = inside(a), bi = inside(b);
      if (ai) o.push(a);
      if (ai !== bi) o.push([edge, a[1] + (b[1] - a[1]) * (edge - a[0]) / (b[0] - a[0])]);
    }
    return o;
  };
  return cut(cut(ring, p => p[0] >= -180, -180), p => p[0] <= 180, 180);
}
const OVERRIDE = { Kosovo: "XK" };
const feats = feature(topo, topo.objects.countries).features;
const items = [];
for (const f of feats) {
  if (String(f.id) === "010") continue;                                    // Antarctica
  let code = f.id != null ? iso.numericToAlpha2(String(f.id).padStart(3, "0")) : null;
  code = code || OVERRIDE[f.properties.name] || null;
  if (!code) continue;                                                     // e.g. Northern Cyprus, Somaliland (no ISO code of their own)
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  // A ring that crosses the antimeridian (Russia, Fiji) jumps from +180 to -180, which would be drawn as one straight line across the whole map.
  // So: unwrap it into one continuous outline (longitudes may run past +-180), cut that outline at +-180 and keep only what is inside the frame.
  // The part that sticks out is found again by trying the outline shifted by +-360 degrees, so it lands on the opposite edge.
  // Nothing is left for the SVG viewport to clip, and no edge ever spans the map.
  const rings = [];
  for (const ring of polys.flat()) {
    let off = 0, crossed = false; const u = [];
    ring.forEach(([lon, lat], i) => {
      if (i && Math.abs(lon + off - u[i - 1][0]) > 180) { off += lon + off - u[i - 1][0] > 0 ? -360 : 360; crossed = true; }
      u.push([lon + off, lat]);
    });
    for (const sh of crossed ? [0, 360, -360] : [0]) { const r = clipLon(u.map(([lon, lat]) => [lon + sh, lat])); if (r.length >= 3) rings.push(r); }
  }
  items.push({ id: code, n: f.properties.name, rings: rings.map(r => r.map(project)) });
}
// the frame is fixed (the whole world, 83.7N to 56S), not fitted to the data, so wrapped copies are clipped instead of stretching the map
const [minX] = project([-180, 0]), [maxX] = project([180, 0]), [, minY] = project([0, 83.7]), [, maxY] = project([0, -56]);
const W = 1000, s = W / (maxX - minX), H = Math.round((maxY - minY) * s);
const f1 = v => String(Math.round(v * 10) / 10);
// polygon area and centroid (shoelace) of one ring in map pixels
function areaCentroid(r) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length], k = x0 * y1 - x1 * y0;
    A += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
  }
  A /= 2;
  return Math.abs(A) < 1e-6 ? { a: 0, x: r[0][0], y: r[0][1] } : { a: Math.abs(A), x: cx / (6 * A), y: cy / (6 * A) };
}
const c = items.map(it => {
  let d = "", total = 0, big = null;
  for (const r of it.rings) {
    const pts = []; let last = "", px = [];
    for (const [x, y] of r) { const X = (x - minX) * s, Y = (y - minY) * s, k = f1(X) + " " + f1(Y); if (k !== last) { pts.push(k); px.push([X, Y]); last = k; } }
    if (pts.length < 3) continue;
    d += "M" + pts.join("L") + "Z";
    const m = areaCentroid(px); total += m.a;
    if (!big || m.a > big.a) big = m;                                     // the label dot goes on the biggest piece (mainland), not on an island
  }
  // a = area in map px (of a 1000 px wide map), x/y = where a marker for the country goes
  return { id: it.id, n: it.n, d, a: Math.round(total), x: big ? Math.round(big.x * 10) / 10 : 0, y: big ? Math.round(big.y * 10) / 10 : 0 };
}).filter(x => x.d).sort((a, b) => a.id.localeCompare(b.id));
// Countries too small to be in the 1:110m outlines at all (microstates, small islands): a marker point only, [lon, lat]. Approximate centre of each.
const POINTS = {
  AD: [1.52, 42.55], AG: [-61.8, 17.1], AI: [-63.05, 18.22], AS: [-170.7, -14.3], AW: [-69.97, 12.52], AX: [19.95, 60.15], BB: [-59.55, 13.19], BH: [50.55, 26.05],
  BL: [-62.85, 17.9], BM: [-64.75, 32.3], CC: [96.83, -12.16], CK: [-159.78, -21.24], CV: [-23.6, 15.1], CW: [-68.99, 12.17], CX: [105.63, -10.48], DM: [-61.37, 15.41],
  FM: [158.2, 6.9], FO: [-6.9, 62.0], GD: [-61.68, 12.12], GG: [-2.58, 49.46], GI: [-5.35, 36.14], GP: [-61.55, 16.25], GU: [144.79, 13.44], HK: [114.17, 22.32],
  IM: [-4.55, 54.24], JE: [-2.13, 49.21], KI: [173.0, 1.87], KM: [43.87, -11.65], KN: [-62.75, 17.33], KY: [-81.25, 19.31], LC: [-60.98, 13.91], LI: [9.55, 47.17],
  MC: [7.42, 43.74], MF: [-63.05, 18.08], MH: [171.18, 7.13], MO: [113.55, 22.2], MP: [145.75, 15.18], MQ: [-61.0, 14.64], MS: [-62.19, 16.74], MT: [14.4, 35.94],
  MU: [57.55, -20.35], MV: [73.5, 3.2], NR: [166.93, -0.53], NU: [-169.87, -19.05], PW: [134.58, 7.51], RE: [55.54, -21.12], SC: [55.45, -4.68], SG: [103.82, 1.35],
  SH: [-5.72, -15.96], SM: [12.46, 43.94], ST: [6.61, 0.19], SX: [-63.06, 18.04], TC: [-71.8, 21.8], TK: [-171.85, -9.2], TO: [-175.2, -21.18], TV: [178.68, -7.48],
  VA: [12.45, 41.9], VC: [-61.2, 13.25], VG: [-64.62, 18.42], VI: [-64.9, 18.34], WF: [-176.2, -13.77], WS: [-172.1, -13.76], YT: [45.17, -12.83], BQ: [-68.27, 12.18],
};
const have = new Set(c.map(x => x.id)), pts = [];
for (const [id, ll] of Object.entries(POINTS)) {
  if (have.has(id)) continue;
  const [X, Y] = project(ll);
  pts.push({ id, x: Math.round((X - minX) * s * 10) / 10, y: Math.round((Y - minY) * s * 10) / 10 });
}
fs.writeFileSync(out, JSON.stringify({ w: W, h: H, src: "Natural Earth 1:110m via world-atlas (public domain); Natural Earth projection", c, p: pts }));
console.log(c.length + " countries + " + pts.length + " point-only places, " + fs.statSync(out).size + " bytes, " + W + "x" + H);
