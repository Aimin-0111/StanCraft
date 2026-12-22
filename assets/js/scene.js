// The night scene behind the first screen: a small isometric block renderer.
// It draws into a low-resolution pixel buffer that CSS scales up, with no library and no image files.
//
//   build()    places the blocks, draws them once under moonlight, and works out
//              what each lamp would light (one list of pixels per lamp)
//   compose()  copies the moonlit picture, then adds the aurora and the lamps that are on
//
// Lamps carry the server's state: cabin windows, campfire, and one lantern per player.

export const MAX_LANTERNS = 8;

const TW = 8, TH = 4, BH = 8;            // half tile width, half tile height, block height (buffer pixels)
const WARM = [1.0, 0.60, 0.25];
const BG = [10, 17, 28];                 // must match --night in style.css
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const SNOW = 1, ICE = 2, LEAF = 3, LOG = 4, PLANK = 5, ROOF = 6, GLASS = 7, DOOR = 8, STONE = 9, LAMP = 10, EMBER = 11, POST = 12, BENCH = 13;
//               top colour          side colour         (0..255, before lighting)
const PAINT = {
  [SNOW]:  [[222, 233, 244], [116, 108, 112]],
  [ICE]:   [[92, 140, 160], [80, 120, 140]],
  [LEAF]:  [[214, 228, 238], [58, 116, 98]],
  [LOG]:   [[150, 116, 84], [112, 76, 54]],
  [PLANK]: [[150, 112, 78], [128, 88, 60]],
  [ROOF]:  [[226, 236, 246], [84, 56, 50]],
  [GLASS]: [[60, 70, 84], [44, 56, 74]],
  [DOOR]:  [[90, 60, 44], [78, 50, 38]],
  [STONE]: [[200, 212, 224], [104, 110, 122]],
  [LAMP]:  [[88, 80, 74], [96, 86, 76]],
  [EMBER]: [[84, 66, 58], [70, 54, 48]],
  [POST]:  [[96, 70, 52], [86, 60, 44]],
  [BENCH]: [[214, 224, 234], [112, 76, 54]],
};
// Blocks smaller than a full cube: half width and height in pixels.
const SMALL = { [POST]: [2, 8], [LAMP]: [4, 7], [EMBER]: [5, 3], [BENCH]: [8, 5] };

// Lantern posts around the camp, in the order they light up.
const SPRUCE = [0, 0, 1, 0, 1, 2, 1, 2, 1, 2];   // branch radius of each layer, from the tip down
const POSTS = [[4, 1], [-6, 6], [2, 8], [-8, 1], [7, 5], [-2, 11], [-10, 7], [9, -1]];
const FIRE = [-1, 3];

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function hash(x, y, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 ^ 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  const n = parseInt(m ? m[1] : "34d399", 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

// campY: optional function giving the camp's height on the page, in CSS pixels from the canvas top.
export function createScene(canvas, { accent, campY } = {}) {
  const ctx = canvas.getContext("2d", { alpha: false });
  const green = hexToRgb(accent);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const want = { windows: 0, fire: 0, lanterns: 0 };
  const level = new Float32Array(2 + MAX_LANTERNS);   // current brightness of each lamp, 0..1
  let W = 0, H = 0, cx = 0, cy = 0, wide = true;
  let image, out, base, sky, lamps = [], fireAt = [0, 0], smokeAt = [0, 0];
  let raf = 0, last = 0, clock = 40, onScreen = true;

  // --- world ---------------------------------------------------------------

  let blocks;                                          // "x,y,z" packed into a number -> material
  const key = (x, y, z) => ((x + 256) * 512 + (z + 256)) * 64 + (y + 16);
  const at = (x, y, z) => blocks.get(key(x, y, z)) || 0;
  const solid = (x, y, z) => { const m = at(x, y, z); return m && !SMALL[m]; };
  const put = (x, y, z, m) => blocks.set(key(x, y, z), m);

  function groundAt(x, z) {
    const d = x + z, u = x - z;
    const camp = smooth(8, 15, Math.hypot(x + 1, z - 1));      // 0 in the clearing, 1 outside
    let h = (noise(x * 0.16 + 9, z * 0.16) * 3.2 - 0.9) * camp;
    h += smooth(-9, -20, d) * (1 + noise(u * 0.09, 4) * 4);      // hills at the back
    if (wide) h *= mix(0.35, 1, smooth(-48, -14, u));
    const lake = Math.hypot((u + 31) / 22, (d - 23) / 11) + noise(x * 0.3, z * 0.3) * 0.28;
    if (wide && lake < 1) return { h: -1, ice: true };
    return { h: Math.round(h), ice: false };
  }

  function backEdge(u) {
    const edge = wide ? mix(4, -19, smooth(-44, -8, u)) : -18;
    return Math.round(edge + noise(u * 0.13, 77) * 4);
  }

  function tree(x, g, z, size) {
    for (let y = 1; y <= 2; y++) put(x, g + y, z, LOG);
    const top = g + size;
    for (let y = g + 2; y <= top; y++) {
      const r = SPRUCE[top - y];
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.abs(a) + Math.abs(b) <= r) put(x + a, y, z + b, LEAF);
      }
    }
  }

  function cabin() {
    for (let x = -5; x <= 0; x++) for (let z = -7; z <= -3; z++) for (let y = 1; y <= 4; y++) {
      const wall = x === -5 || x === 0 || z === -7 || z === -3;
      if (wall) put(x, y, z, (x === -5 || x === 0) && (z === -7 || z === -3) ? LOG : PLANK);
    }
    put(-2, 1, -3, DOOR); put(-2, 2, -3, DOOR);
    put(-4, 2, -3, GLASS); put(0, 2, -5, GLASS);
    for (let x = -6; x <= 0; x++) for (let dz = -3; dz <= 3; dz++) {
      const y = 7 - Math.abs(dz);
      put(x, y, -5 + dz, ROOF);
      if (x === 0 || x === -5) for (let yy = 5; yy < y; yy++) put(x, yy, -5 + dz, PLANK);
    }
    put(-4, 7, -6, STONE); put(-4, 8, -6, STONE);
  }

  // --- drawing -------------------------------------------------------------

  function build() {
    const cssW = canvas.clientWidth, cssH = canvas.clientHeight;
    if (!cssW || !cssH) return;
    const px = cssW > 1900 ? 3 : 2;                     // screen pixels per buffer pixel
    wide = cssW >= 860;
    W = canvas.width = Math.ceil(cssW / px);
    H = canvas.height = Math.ceil(cssH / px);
    cx = Math.round(W * (wide ? 0.73 : 0.52));
    cy = Math.round((campY && campY()) / px || H * 0.64);
    image = ctx.createImageData(W, H);
    out = new Uint32Array(image.data.buffer);
    base = new Uint32Array(W * H);
    sky = new Uint8Array(W * H).fill(1);                // 1 where the aurora may show
    blocks = new Map();

    paintSky();

    // Columns that can appear on screen, back to front.
    const uMin = Math.floor(-cx / TW) - 3, uMax = Math.ceil((W - cx) / TW) + 3;
    const dMax = Math.ceil((H - cy) / TH) + 10;
    const columns = [];
    for (let d = -30; d <= dMax; d++) for (let u = uMin; u <= uMax; u++) {
      if ((d + u) & 1) continue;                        // x and z must be whole numbers
      if (d < backEdge(u)) continue;
      const x = (d + u) / 2, z = (d - u) / 2, g = groundAt(x, z);
      columns.push([x, z, d, u, g.h]);
      put(x, g.h, z, g.ice ? ICE : SNOW);
      for (let y = g.h - 1; y >= g.h - 3; y--) put(x, y, z, SNOW);
    }
    const trunks = [];
    for (const [x, z, d, u, g] of columns) {
      if (Math.hypot(x + 1, z - 2) < 12.5 || at(x, g, z) === ICE) continue;
      if (d > 5 && Math.abs(u + 3) < 16) continue;         // keep the view of the camp open
      const density = wide && u < -16 ? 0.05 : d < -8 ? 0.1 : 0.07;
      if (hash(x, z, 5) > density || (wide && u < -20 && d > 8)) continue;
      if (trunks.some(([a, b]) => Math.abs(a - x) + Math.abs(b - z) < 4)) continue;
      trunks.push([x, z]);
      tree(x, g, z, (wide && u < -24 ? 4 : 5) + Math.floor(hash(x, z, 6) * 4));
    }
    cabin();
    for (const [x, z] of [[2, 3], [2, 4], [-1, 6], [0, 6], [-4, 3], [-4, 4]]) put(x, 1, z, BENCH);
    put(FIRE[0], 1, FIRE[1], EMBER);
    for (const [x, z] of POSTS) { put(x, 1, z, POST); put(x, 2, z, LAMP); }

    // Every block, sorted back to front then bottom to top.
    const list = [];
    for (const [k, m] of blocks) {
      const y = (k % 64) - 16, rest = Math.floor(k / 64), z = (rest % 512) - 256, x = Math.floor(rest / 512) - 256;
      list.push([x, y, z, m]);
    }
    list.sort((a, b) => (a[0] + a[2]) - (b[0] + b[2]) || a[1] - b[1]);

    const paint = [new Uint8Array(W * H), new Uint8Array(W * H), new Uint8Array(W * H)];
    const owner = new Uint32Array(W * H);               // which face each pixel belongs to (0 = sky)
    const faces = [null];
    for (const [x, y, z, m] of list) {
      const sx = cx + (x - z) * TW - TW, sy = cy + (x + z) * TH - y * BH - TH;
      if (sx > W || sx + 16 < 0 || sy > H || sy + 16 < 0) continue;
      const small = !!SMALL[m];
      if (small || !solid(x, y + 1, z)) face(x, y, z, m, 0, sx, sy);
      if (small || !solid(x, y, z + 1)) face(x, y, z, m, 1, sx, sy);
      if (small || !solid(x + 1, y, z)) face(x, y, z, m, 2, sx, sy);
    }

    // Moonlight: comes from the upper right, with block shadows.
    function face(x, y, z, m, side, sx, sy) {
      let light = [0.44, 0.17, 0.29][side];
      if (side === 0) {
        for (let s = 1; s < 12; s++) {
          const h = y + 1 + s * 0.62;
          if (solid(Math.round(x + s * 0.95), Math.floor(h), Math.round(z - s * 0.35))) { light *= 0.6; break; }
        }
      }
      const d = x + z;
      const fog = smooth(-6, -34, d) * 0.62;
      const id = faces.length;
      faces.push([x, y, z, side, m]);
      const [top, flank] = PAINT[m];
      const col = side === 0 ? (m === LEAF && hash(x, y, z) < 0.3 ? flank : top) : flank;
      const plot = (px, py, tx, ty) => {
        if (px < 0 || py < 0 || px >= W || py >= H) return;
        let c = col, k = 1 + (hash(px, py, id) - 0.5) * (m === ICE ? 0.05 : 0.13);
        if (side) {
          const cap = m === SNOW || m === ROOF || m === STONE;
          if (cap && !solid(x, y + 1, z) && ty < 2 + (hash(x * 7 + tx, z, y) < 0.45 ? 1 : 0)) c = top;
          else if ((m === PLANK || m === LOG) && ty % 4 === 3) k *= 0.72;
          else if (m === GLASS && (tx === 0 || tx === 7 || ty === 0 || ty === 7)) c = PAINT[PLANK][1];
          else if (m === LAMP && (ty === 0 || ty === 6)) k *= 0.55;
        }
        const i = py * W + px;
        owner[i] = id;
        sky[i] = 0;
        const fade = py > H - 46 && (py - (H - 46)) / 44 > BAYER[(py & 3) * 4 + (px & 3)] ? 1 : 0;
        if (fade) { owner[i] = 0; base[i] = pack(BG[0], BG[1], BG[2]); paint[0][i] = paint[1][i] = paint[2][i] = 0; return; }
        paint[0][i] = c[0]; paint[1][i] = c[1]; paint[2][i] = c[2];
        const l = light * k;
        base[i] = pack(
          mix(c[0] * l * 0.66, 19, fog),
          mix(c[1] * l * 0.96 + 3, 42, fog),
          mix(c[2] * l * 1.24 + 9, 58, fog));
      };
      if (SMALL[m]) {
        const [w, h] = SMALL[m], mx = sx + 8, floor = sy + 12;
        for (let c = 0; c < w; c++) {
          const drop = (w - c) >> 1;                    // the cube's lower edge rises away from the middle
          if (side === 1) for (let t = 0; t < h; t++) plot(mx - 1 - c, floor + drop - h + t, w - 1 - c, t);
          if (side === 2) for (let t = 0; t < h; t++) plot(mx + c, floor + drop - h + t, w - 1 - c, t);
          if (side === 0) for (let t = -drop; t < drop; t++) { plot(mx - 1 - c, floor - h + t, c, 3); plot(mx + c, floor - h + t, c, 3); }
        }
      } else if (side === 0) {
        for (let r = 0; r < 8; r++) {
          const w = r < 4 ? 2 + r * 4 : 30 - r * 4;
          for (let c = 0; c < w; c++) plot(sx + 8 - w / 2 + c, sy + r, c, r);
        }
      } else {
        for (let c = 0; c < 8; c++) {
          const px = side === 1 ? sx + c : sx + 15 - c;
          const y0 = sy + TH + ((c + 1) >> 1);
          for (let t = 0; t < BH; t++) plot(px, y0 + t, c, t);
        }
      }
    }

    // What each lamp adds to the picture.
    const lampDefs = [
      { from: [[-4, 2, -1.7], [1.4, 2, -5]], radius: 7, power: 0.75, glows: (f) => f[4] === GLASS },
      { from: [[FIRE[0], 2, FIRE[1]]], radius: 13, power: 1.05, glows: (f) => f[4] === EMBER },
      ...POSTS.map(([x, z]) => ({ from: [[x, 2, z]], radius: 7.5, power: 0.95, glows: (f) => f[4] === LAMP && f[0] === x && f[2] === z })),
    ];
    lamps = lampDefs.map((def) => {
      const gain = new Float32Array(faces.length);
      for (let i = 1; i < faces.length; i++) {
        const f = faces[i];
        if (def.glows(f)) { gain[i] = f[4] === GLASS || f[4] === LAMP ? 3.4 : 2.2; continue; }
        for (const p of def.from) gain[i] += reach(f, p, def);
      }
      const index = [], add = [];
      for (let i = 0; i < owner.length; i++) {
        const g = gain[owner[i]];
        if (g < 0.02) continue;
        const f = faces[owner[i]];
        const own = def.glows(f) && f[3] && paint[0][i] === PAINT[f[4]][1][0];
        index.push(i);
        if (own) add.push(255, 190, 96);
        else add.push(paint[0][i] * g * WARM[0], paint[1][i] * g * WARM[1], paint[2][i] * g * WARM[2]);
      }
      return { index: Uint32Array.from(index), add: Float32Array.from(add) };
    });

    const screen = (x, y, z) => [cx + (x - z) * TW, Math.round(cy + (x + z) * TH - y * BH)];
    fireAt = screen(FIRE[0], 0.9, FIRE[1]);
    smokeAt = screen(-4, 9, -6);
    compose();
  }

  function reach(f, p, def) {
    const n = [[0, 0.5, 0], [0, 0, 0.5], [0.5, 0, 0]][f[3]];
    const o = [f[0] + n[0], f[1] + n[1], f[2] + n[2]];
    const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    const dist = Math.hypot(...v);
    if (dist >= def.radius) return 0;
    const facing = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) * 2 / (dist || 1);
    if (facing <= 0) return 0;
    let g = def.power * (1 - dist / def.radius) ** 1.5 * (0.35 + 0.65 * facing);
    for (let s = 0.7; s < dist - 0.9; s += 0.5) {
      const t = s / dist;
      if (solid(Math.round(o[0] + n[0] * 0.3 + v[0] * t), Math.round(o[1] + n[1] * 0.3 + v[1] * t), Math.round(o[2] + n[2] * 0.3 + v[2] * t))) { g *= 0.12; break; }
    }
    return g;
  }

  const pack = (r, g, b) => (255 << 24 | (b > 255 ? 255 : b) << 16 | (g > 255 ? 255 : g) << 8 | (r > 255 ? 255 : r)) >>> 0;

  function paintSky() {
    const horizon = cy - (wide ? 60 : 40);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const b = BAYER[(y & 3) * 4 + (x & 3)];
      const t = Math.floor(clamp(y / horizon) ** 1.7 * 9 + b) / 9;   // dithered bands
      base[y * W + x] = pack(mix(10, 23, t), mix(17, 50, t), mix(28, 66, t));
    }
    for (let i = 0; i < W * H / 750; i++) {
      const x = Math.floor(hash(i, 1) * W), y = Math.floor(hash(i, 2) ** 1.3 * horizon), s = hash(i, 3);
      base[y * W + x] = s > 0.9 ? pack(225, 236, 245) : s > 0.5 ? pack(118, 142, 165) : pack(62, 84, 106);
    }
    const mx = Math.round(W * (wide ? 0.915 : 0.84)), my = Math.round(wide ? H * 0.17 : 46), r = wide ? 8 : 7;
    for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
      const i = (my + y) * W + mx + x;
      const crater = noise(x * 0.33 + 5, y * 0.33 + 3) > 0.62;
      base[i] = crater ? pack(186, 200, 212) : pack(228, 236, 242);
      sky[i] = 0;
    }
    // Two far ridges, stepping down towards the lake.
    for (const [seed, lift, tall, color] of [[30, 6, 46, [21, 46, 62]], [60, -8, 30, [15, 34, 48]]]) {
      for (let x = 0; x < W; x++) {
        const c = Math.floor(x / 4), slope = wide ? mix(-34, 0, smooth(0.1, 0.5, x / W)) : 0;
        const top = horizon - Math.round((slope + lift + noise(c * 0.06, seed) * tall + noise(c * 0.3, seed + 1) * 10) / 4) * 4;
        for (let y = Math.max(0, top); y < H; y++) { const i = y * W + x; base[i] = pack(...color); sky[i] = 0; }
      }
    }
  }

  function aurora() {
    const horizon = cy - (wide ? 60 : 40);
    const violet = [126, 92, 214];
    for (let c = 0; c < 2; c++) {
      for (let x = 0; x < W; x++) {
        const n = x / 320 * (wide ? 1 : 1.7) + c * 3.1;
        const calm = wide ? mix(0.1, 1, smooth(0.3, 0.62, x / W)) : 0.85;   // keep the sky quiet behind the text
        const rays = 0.45 + 0.55 * noise(x * 0.11 + c * 50, clock * 0.16);
        const power = calm * rays * smooth(0.12, 0.62, noise(n * 2.2 + clock * 0.018, 10 + c + clock * 0.012)) * (c ? 0.55 : 0.95);
        if (power < 0.04) continue;
        const foot = horizon - (wide ? 58 : 34) - c * 30 + Math.sin(n * 3.1 + clock * 0.05) * 15 + Math.sin(n * 7.3 - clock * 0.035) * 6;
        const tall = (wide ? 118 : 74) * (0.55 + 0.6 * noise(x * 0.05 + 7, clock * 0.05 + c));
        for (let y = Math.min(H - 1, Math.floor(foot)); y > foot - tall && y >= 0; y--) {
          const i = y * W + x;
          if (!sky[i]) continue;
          const v = (foot - y) / tall;
          const a = power * (v < 0.1 ? v / 0.1 : (1 - (v - 0.1) / 0.9) ** 1.7);
          const q = Math.floor(a * 7 + BAYER[(y & 3) * 4 + (x & 3)]) / 7 * 0.95;
          if (!q) continue;
          const o = out[i], m = smooth(0.25, 0.9, v);
          out[i] = pack((o & 255) + mix(green[0], violet[0], m) * q, (o >> 8 & 255) + mix(green[1], violet[1], m) * q, (o >> 16 & 255) + mix(green[2], violet[2], m) * q);
        }
      }
    }
  }

  function compose() {
    if (!W) return;
    out.set(base);
    aurora();
    lamps.forEach((lamp, n) => {
      let k = level[n];
      if (k <= 0.01) return;
      if (n === 1 && !still.matches) k *= 0.9 + 0.14 * noise(clock * 3.1, 2);
      const { index, add } = lamp;
      for (let j = 0, a = 0; j < index.length; j++, a += 3) {
        const o = out[index[j]];
        out[index[j]] = pack((o & 255) + add[a] * k, (o >> 8 & 255) + add[a + 1] * k, (o >> 16 & 255) + add[a + 2] * k);
      }
    });
    if (level[1] > 0.05) flames(level[1]);
    if (level[0] > 0.5) smoke();
    ctx.putImageData(image, 0, 0);
  }

  function dot(x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H) out[y * W + x] = c; }

  function flames(k) {
    const step = Math.floor(clock * 7);
    for (let x = -4; x <= 4; x++) {
      const h = Math.round((11 - Math.abs(x) * 2.2) * k * (0.65 + 0.5 * hash(x, step)));
      for (let y = 0; y < h; y++) {
        const t = y / 11 + Math.abs(x) * 0.09;
        dot(fireAt[0] + x, fireAt[1] + 1 - y, t < 0.25 ? pack(255, 240, 190) : t < 0.55 ? pack(255, 186, 84) : pack(238, 110, 48));
      }
    }
  }

  function smoke() {
    for (let i = 0; i < 5; i++) {
      const t = (clock * 0.16 + i / 5) % 1;
      const x = Math.round(smokeAt[0] + Math.sin(t * 5 + i) * 3 + t * 9), y = Math.round(smokeAt[1] - t * 34), r = 1 + Math.round(t * 2);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (BAYER[((y + b) & 3) * 4 + ((x + a) & 3)] < 0.62 * (1 - t)) dot(x + a, y + b, pack(118, 138, 156));
      }
    }
  }

  // --- time ----------------------------------------------------------------

  const target = (n) => (n === 0 ? want.windows : n === 1 ? want.fire : n - 2 < want.lanterns ? 1 : 0);

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 80) return;                        // about 12 images a second is enough for pixel art
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    clock += dt;
    // Lamps light one after the other: a lamp waits until the one before it is half lit.
    for (let n = 0; n < level.length; n++) {
      const goal = target(n);
      if (goal > level[n]) {
        if (n && target(n - 1) > 0 && level[n - 1] < 0.5) continue;
        level[n] = Math.min(goal, level[n] + dt * 2.6);
      } else level[n] = Math.max(goal, level[n] - dt * 2.6);
    }
    compose();
  }

  function run() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (still.matches) { settle(); return; }
    if (onScreen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function settle() {
    for (let n = 0; n < level.length; n++) level[n] = target(n);
    compose();
  }

  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener("visibilitychange", run);
  still.addEventListener("change", run);
  let size = "", timer = 0;
  new ResizeObserver(() => {
    const now = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (now === size) return;
    const first = !size;
    size = now;
    clearTimeout(timer);
    timer = setTimeout(() => { build(); if (still.matches) settle(); }, first ? 0 : 120);
  }).observe(canvas);
  run();

  return {
    set({ windows = 0, fire = 0, lanterns = 0 }) {
      want.windows = windows;
      want.fire = fire;
      want.lanterns = Math.min(MAX_LANTERNS, lanterns);
      if (still.matches) settle();
    },
  };
}
