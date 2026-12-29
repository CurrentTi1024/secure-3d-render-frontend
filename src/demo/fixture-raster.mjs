/**
 * Demo-only orthographic CPU raster of the approved V2 authored synthetic
 * EFEM, orange industrial arm and separate gripper (prototype-v2.html).
 * No production mesh, GLB, URDF, model download or WebGL is used.
 */
const pi = Math.PI,
  rad = pi / 180,
  cos = Math.cos,
  sin = Math.sin,
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  add = (a, b) => a.map((x, i) => x + b[i]),
  sub = (a, b) => a.map((x, i) => x - b[i]),
  mul = (a, s) => a.map((x) => x * s),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  O = [0, 0, 0],
  axes = [X, Y, Z];

function model(type) {
  let group = "base";
  const tris = [],
    steel = 0x8392a6,
    dark = 0x263448,
    black = 0x142131,
    white = 0xeff4fa,
    silver = 0xc3cfdd,
    orange = 0xff8118,
    bright = 0xff9e25,
    blue = 0x2962e1;
  function poly(p, c) {
    for (let i = 2; i < p.length; i++)
      tris.push([p[0], p[i - 1], p[i], c, group]);
  }
  function box(x, y, z, w, h, d, c, bevel = 0, angle = 0) {
    const a = w / 2,
      b = h / 2,
      t = d / 2,
      k = Math.min(bevel, a, b);
    let path = k
      ? [
          [-a + k, -b],
          [a - k, -b],
          [a, -b + k],
          [a, b - k],
          [a - k, b],
          [-a + k, b],
          [-a, b - k],
          [-a, -b + k],
        ]
      : [
          [-a, -b],
          [a, -b],
          [a, b],
          [-a, b],
        ];
    let face = (s) =>
      path.map(([u, v]) => [
        x + u * cos(angle) - v * sin(angle),
        y + v * cos(angle) + u * sin(angle),
        z + s * t,
      ]);
    sides(face(-1), face(1), c);
  }
  function sides(a, b, c) {
    poly(a.slice().reverse(), c);
    poly(b, c);
    a.forEach((p, i) => {
      let j = (i + 1) % a.length;
      poly([p, a[j], b[j], b[i]], c);
    });
  }
  function cyl(x, y, z, r, h, c, ax = Y, n = 32, r2 = r) {
    let u = unit(cross(ax, Math.abs(ax[1]) > 0.9 ? Z : Y)),
      v = cross(ax, u);
    const ring = (s, R) =>
      Array.from({ length: n }, (_, i) => {
        let t = (i * 2 * pi) / n;
        return add(
          [x, y, z],
          add(
            mul(ax, (h * s) / 2),
            add(mul(u, R * cos(t)), mul(v, R * sin(t))),
          ),
        );
      });
    sides(ring(-1, r), ring(1, r2), c);
  }
  function rod(a, b, r, c, n = 10) {
    const q = sub(b, a);
    cyl(...mul(add(a, b), 0.5), r, Math.hypot(...q), c, unit(q), n);
  }
  function line(p, r, c) {
    for (let i = 1; i < p.length; i++) rod(p[i - 1], p[i], r, c);
  }
  function beam(a, b, h, d, c, z = 0) {
    let [x, y] = sub(b, a);
    box(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      z,
      Math.hypot(x, y) + h * 0.7,
      h,
      d,
      c,
      h * 0.28,
      Math.atan2(y, x),
    );
  }
  if (type === 5) {
    cyl(0, 12, 0, 64, 24, dark, Y, 28);
    cyl(0, 30, 0, 52, 15, silver, Y, 24);
    box(0, 56, 0, 145, 57, 92, 0x0b8992, 14);
    box(0, 67, 50, 95, 23, 8, 0x344963, 4);
    for (const side of [-1, 1]) {
      const col = side < 0 ? 0x92adb9 : 0xaabfc7;
      cyl(side * 62, 78, 0, 11, 65, dark, Z, 16);
      box(side * 78, 102, 0, 30, 58, 31, col, 5, -side * 0.35);
      box(side * 109, 145, 0, 27, 58, 29, col, 5, side * 0.5);
      box(side * 122, 175, 0, 34, 22, 36, col, 5);
      box(side * 111, 183, 0, 21, 11, 28, side < 0 ? 0x25585f : 0x2e6268, 3);
    }
  } else if (type === 0) {
    box(0, 20, 0, 542, 40, 510, dark, 12);
    for (let x of [-230, 230])
      for (let z of [-215, 215]) cyl(x, 48, z, 15, 20, silver, Y, 6);
    for (let [y, r, h, c, r2] of [
      [61, 249, 42, black],
      [95, 237, 26, steel],
      [138, 230, 60, orange, 205],
      [182, 205, 28, dark],
      [205, 207, 18, black],
      [252, 210, 76, orange, 182],
      [309, 182, 38, bright],
    ])
      cyl(0, y, 0, r, h, c, Y, 44, r2);
    group = "waist";
    box(-36, 347, 0, 329, 205, 272, orange, 47);
    box(-177, 352, 0, 175, 192, 245, orange, 28);
    for (let i = 0; i < 7; i++) box(-254 + i * 14, 362, 125, 7, 84, 8, dark);
    const a = [0, 412, 0],
      b = [-245, 1096, 0],
      c = [385, 1335, 0],
      e = [710, 1335, 0];
    group = "upper";
    beam(a, b, 243, 213, orange);
    beam([0, 488, 0], [-195, 1049, 0], 152, 222, bright);
    group = "forearm";
    beam(b, c, 205, 196, orange);
    beam([-156, 1129, 0], [324, 1310, 0], 130, 205, bright);
    box(39, 1211, 105, 199, 61, 10, black, 6, 0.362);
    for (let i = 0; i < 4; i++)
      box(
        -24 + i * 31,
        1187 + i * 12,
        112,
        16,
        35,
        6,
        i === 0 ? orange : white,
        0,
        0.362,
      );
    box(-246, 1057, -115, 415, 231, 188, orange, 43, 0.362);
    box(-418, 979, -118, 164, 169, 176, dark, 26, 0.362);
    for (let i = 0; i < 5; i++)
      box(-480 + i * 17, 961 + i * 6, -23, 7, 85, 6, black, 0, 0.36);
    group = "wrist";
    cyl(513, 1335, 0, 115, 274, orange, X, 36, 87);
    for (let [x, r, l, col] of [
      [557, 108, 25, black],
      [606, 102, 55, orange],
      [644, 92, 18, steel],
      [661, 90, 25, black],
      [708, 92, 92, orange],
    ])
      cyl(x, 1335, 0, r, l, col, X);
    for (let [p, r] of [
      [a, 161],
      [b, 143],
      [c, 120],
      [e, 89],
    ]) {
      group = p === a ? "upper" : p === b ? "forearm" : "wrist";
      const [x, y] = p,
        t = r * 0.89;
      cyl(x, y, 0, r, t * 2, orange, Z, 40);
      for (let s of [1, -1]) {
        cyl(x, y, s * (t + 9), r * 0.83, 20, black, Z);
        cyl(x, y, s * (t + 24), r * 0.73, 13, dark, Z);
        cyl(x, y, s * (t + 33), r * 0.56, 9, steel, Z);
        cyl(x, y, s * (t + 39), r * 0.46, 7, black, Z);
        cyl(x, y, s * (t + 44), r * 0.32, 6, dark, Z);
        if (s === 1)
          for (let j = 0; j < 8; j++)
            cyl(
              x + cos((j * pi) / 4) * r * 0.646,
              y + sin((j * pi) / 4) * r * 0.646,
              s * (t + 33),
              r * 0.045,
              10,
              silver,
              Z,
              6,
            );
      }
    }
    group = "upper";
    line(
      [
        [-165, 333, -111],
        [-308, 451, -139],
        [-385, 827, -132],
        [-380, 1097, -103],
      ],
      19,
      black,
    );
    group = "forearm";
    line(
      [
        [-380, 1097, -103],
        [-329, 1258, -104],
        [-182, 1340, -105],
        [88, 1407, -90],
        [288, 1457, -57],
        [450, 1425, -50],
      ],
      19,
      black,
    );
    group = "upper";
    for (let i = 0; i < 3; i++)
      rod(
        [-383 + i * 3, 869 + 39 * i, -132],
        [-383 + i * 3, 880 + 39 * i, -132],
        23,
        steel,
      );
    group = "wrist";
    cyl(756, 1335, 0, 82, 22, silver, X);
    cyl(773, 1335, 0, 60, 12, dark, X);
  } else if (type === 2) {
    box(0, 68, 0, 1030, 136, 756, dark);
    box(0, 757, 0, 1080, 1302, 790, white, 18);
    box(0, 777, 0, 1098, 44, 811, dark);
    for (let s of [-1, 1]) {
      box(263 * s, 438, 407, 509, 597, 21, steel, 7);
      box(263 * s, 438, 422, 501, 588, 10, 0xe0e7ee, 5);
      box(70 * s, 625, 431, 24, 111, 16, dark, 7);
      for (let j = 0; j < 6; j++)
        box(289 * s, 202 + j * 23, 431, 295, 8, 9, steel, 2);
      box(544 * s, 1065, 5, 16, 466, 615, steel);
      box(555 * s, 1065, 5, 10, 451, 602, 0xd5dfe9);
      for (let j = 0; j < 7; j++)
        box(s * 565, 1128 + j * 14, -90, 8, 6, 309, dark);
      box(545 * s, 473, -24, 15, 437, 585, 0xc9d5e0);
      for (let j = 0; j < 8; j++)
        box(554 * s, 376 + j * 22, -100, 7, 10, 287, steel);
    }
    box(-89, 1050, 413, 803, 446, 42, dark, 26);
    box(-89, 1050, 438, 753, 398, 20, black, 14);
    box(-89, 1052, 451, 703, 346, 10, 0x1a3549, 10);
    for (let i = 0; i < 4; i++)
      box(
        -321 + i * 60,
        1051,
        458,
        i === 0 ? 62 : 18,
        351,
        4,
        0x28495b,
        0,
        -0.44,
      );
    box(-90, 903, 457, 639, 13, 6, 0x456276);
    box(-99, 1048, 459, 17, 371, 6, dark);
    box(419, 1103, 425, 168, 211, 82, dark, 11);
    box(419, 1121, 468, 135, 133, 10, 0x366294);
    for (let j = 0; j < 4; j++)
      box(414, 1160 - j * 23, 476, 91 - j * 12, 9, 4, j ? 0x9cc4ed : 0x53ecde);
    cyl(417, 915, 432, 39, 48, 0xffb51e, Z);
    cyl(417, 915, 467, 25, 38, 0xe64a32, Z);
    box(0, 1364, 0, 1098, 136, 819, white, 12);
    box(-362, 1366, 414, 230, 18, 12, blue);
    box(-193, 1366, 414, 70, 18, 12, steel);
    box(388, 1366, 414, 153, 23, 12, 0x13cba4);
    box(-65, 1448, -38, 675, 35, 488, steel, 13);
    for (let j = 0; j < 12; j++)
      box(-345 + j * 51, 1470, -40, 20, 14, 392, dark);
    cyl(431, 1483, -199, 19, 126, dark);
    [black, 0x0cc99a, 0xffb42a, 0xe84c43, black].forEach((c, i) =>
      cyl(431, 1535 + i * 38, -199, 41, 37, c),
    );
  }
  const coords = tris.flatMap((t) => t.slice(0, 3)),
    lo = axes.map((_, i) => Math.min(...coords.map((p) => p[i]))),
    hi = axes.map((_, i) => Math.max(...coords.map((p) => p[i])));
  const origin = [(hi[0] + lo[0]) / 2, lo[1], (hi[2] + lo[2]) / 2];
  return { dims: sub(hi, lo).map(Math.round), origin, triangles: tris };
}

// Exact authored shapes above stay independent from the production renderer.
// Pose transforms are intentionally restricted to this three-object teaching case.
const shapes = { machine: model(2), arm: model(0), gripper: model(5) };
const baseDims = {
  machine: [1138, 1706, 896],
  arm: [580, 820, 400],
  gripper: [278, 189, 128],
};
const kindOf = (row) =>
  row.assetId === "demo-machine"
    ? "machine"
    : row.assetId === "demo-arm"
      ? "arm"
      : "gripper";
const scaleFor = (row, kind) =>
  (row.dimensionsMm ?? baseDims[kind]).map((v, i) => v / shapes[kind].dims[i]);
const pivot = (p, at, axis, angle) => {
  if (!angle) return p;
  const v = sub(p, at);
  return add(
    at,
    add(
      add(mul(v, cos(angle)), mul(cross(axis, v), sin(angle))),
      mul(axis, dot(axis, v) * (1 - cos(angle))),
    ),
  );
};
const shoulder = [0, 412, 0],
  elbow = [-245, 1096, 0],
  wrist = [385, 1335, 0],
  flange = [779, 1335, 0];
function armPose(p, group, row) {
  const q = row.joints ?? {};
  if (group === "wrist") {
    p = pivot(p, flange, X, q.J6 ?? 0);
    p = pivot(p, wrist, Z, q.J5 ?? 0);
    p = pivot(p, wrist, X, q.J4 ?? 0);
  }
  if (group === "wrist" || group === "forearm")
    p = pivot(p, elbow, Z, q.J3 ?? 0);
  if (["upper", "forearm", "wrist"].includes(group))
    p = pivot(p, shoulder, Z, q.J2 ?? 0);
  if (group !== "base") p = pivot(p, O, Y, q.J1 ?? 0);
  return p;
}
function rowTransform(p, row) {
  const rotation = row.rotationDeg ?? O;
  let v = pivot(p, O, X, rotation[0] * rad);
  v = pivot(v, O, Y, rotation[1] * rad);
  v = pivot(v, O, Z, rotation[2] * rad);
  return add(v, row.positionMm ?? O);
}
function armWorld(p, group, row, scale) {
  return rowTransform(
    sub(armPose(p, group, row), shapes.arm.origin).map((v, i) => v * scale[i]),
    row,
  );
}
function gripperPose(p, color, row) {
  const side = [0x92adb9, 0x25585f].includes(color)
    ? -1
    : [0xaabfc7, 0x2e6268].includes(color)
      ? 1
      : 0;
  if (!side) return p;
  return pivot(
    p,
    [side * 62, 78, 0],
    Z,
    -side * (row.joints?.["夾爪開合"] ?? 0),
  );
}
function trianglesFor(row, rows) {
  const kind = kindOf(row),
    shape = shapes[kind],
    scale = scaleFor(row, kind);
  const parent =
    kind === "gripper" &&
    rows.find((r) => r.id === row.parentId && kindOf(r) === "arm");
  const parentScale = parent && scaleFor(parent, "arm");
  return shape.triangles.map((t) => {
    const color = t[3],
      group = t[4];
    const points = t.slice(0, 3).map((p) => {
      if (kind === "arm") return armWorld(p, group, row, scale);
      const posed = kind === "gripper" ? gripperPose(p, color, row) : p;
      const local = sub(posed, shape.origin).map((v, i) => v * scale[i]);
      if (parent) {
        // +Y on the teach gripper points away from the arm flange (+X).
        // Map back into the parent's authored coordinate system before FK.
        const mounted = [local[1] + 8, -local[0], local[2]].map(
          (v, i) => v / parentScale[i],
        );
        return armWorld(add(flange, mounted), "wrist", parent, parentScale);
      }
      return rowTransform(local, row);
    });
    return [...points, color];
  });
}
function basis(view, camera) {
  const fixed = {
    front: [0, 0],
    back: [pi, 0],
    left: [-pi / 2, 0],
    right: [pi / 2, 0],
    top: [0, pi / 2],
    bottom: [0, -pi / 2],
    iso: [pi / 4, Math.atan(1 / Math.sqrt(2))],
  };
  const [yaw, pitch] =
    view === "orbit" &&
    camera &&
    Number.isFinite(camera.azimuth) &&
    Number.isFinite(camera.elevation)
      ? [camera.azimuth * rad, camera.elevation * rad]
      : (fixed[view] ?? fixed.iso);
  const right = [cos(yaw), 0, -sin(yaw)],
    toward = [sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)];
  return [right, cross(toward, right), toward];
}

/** Raster layers use the same camera and full-scene framing. No model bytes
 * leave the fixture; the current editor receives the normal PNG contract. */
export function drawFixtureScene(
  rows,
  view = "iso",
  width = 1000,
  height = 700,
  only,
  except,
  camera,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx || !rows.length) return canvas;
  const supersample =
    width * height <= 360000
      ? Math.min(1.6, Math.sqrt(1000000 / (width * height)))
      : 1;
  const W = Math.max(1, Math.round(width * supersample)),
    H = Math.max(1, Math.round(height * supersample));
  const image = ctx.createImageData(W, H),
    px = image.data,
    depth = new Float32Array(W * H).fill(-1e8),
    ids = new Uint16Array(W * H);
  const [u, v, w] = basis(view, camera),
    geometry = rows.map((row) => ({ row, triangles: trianglesFor(row, rows) }));
  let l = Infinity,
    r = -Infinity,
    d = Infinity,
    t = -Infinity;
  for (const { triangles } of geometry)
    for (const face of triangles)
      for (const p of face.slice(0, 3)) {
        const a = dot(u, p),
          b = dot(v, p);
        l = Math.min(l, a);
        r = Math.max(r, a);
        d = Math.min(d, b);
        t = Math.max(t, b);
      }
  const scale = Math.min(
    (W * 0.82) / Math.max(1, r - l),
    (H * 0.82) / Math.max(1, t - d),
  );
  const cx = W / 2 - ((l + r) * scale) / 2,
    cy = H / 2 + ((d + t) * scale) / 2;
  const screen = (p) => [
    cx + dot(u, p) * scale,
    cy - dot(v, p) * scale,
    dot(w, p) * scale,
  ];
  const sun = unit([-0.35, 0.88, 0.52]),
    half = unit(add(sun, w));
  // Z-buffer, lit material facets and ambient edge shading adapted from V2.
  for (let n = 0; n < geometry.length; n++) {
    const { row, triangles } = geometry[n];
    if ((only && row.id !== only) || row.id === except) continue;
    for (const [A, B, C, color] of triangles) {
      const a = screen(A),
        b = screen(B),
        c = screen(C);
      const x1 = b[0] - a[0],
        y1 = b[1] - a[1],
        x2 = c[0] - a[0],
        y2 = c[1] - a[1],
        det = x1 * y2 - x2 * y1;
      if (det >= -0.00001) continue;
      const minx = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))),
        maxx = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]))),
        miny = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))),
        maxy = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1])));
      if (maxx < minx || maxy < miny) continue;
      const z1 = b[2] - a[2],
        z2 = c[2] - a[2],
        normal = unit([z1 * y2 - y1 * z2, z1 * x2 - x1 * z2, -det]);
      const N = add(
        mul(u, normal[0]),
        add(mul(v, normal[1]), mul(w, normal[2])),
      );
      const lum = 0.77 + 0.29 * dot(N, sun) + 0.063 * N[1],
        gloss = 42 * Math.pow(Math.max(0, dot(N, half)), 17);
      const R = (color >> 16) * lum + gloss,
        G = ((color >> 8) & 255) * lum + gloss,
        Bb = (color & 255) * lum + gloss + 3;
      for (let y = miny; y <= maxy; y++) {
        let k = y * W + minx;
        for (let x = minx; x <= maxx; x++, k++) {
          const p = ((x - a[0]) * y2 - (y - a[1]) * x2) / det,
            q = ((y - a[1]) * x1 - (x - a[0]) * y1) / det;
          if (p < -0.00001 || q < -0.00001 || p + q > 1.00001) continue;
          const z = a[2] + p * z1 + q * z2;
          if (z <= depth[k]) continue;
          depth[k] = z;
          ids[k] = n + 1;
          const i = k * 4;
          px[i] = R;
          px[i + 1] = G;
          px[i + 2] = Bb;
          px[i + 3] = 255;
        }
      }
    }
  }
  const radius = Math.max(2, Math.round(26 * scale)),
    ambient = [-radius, radius, -W * radius, W * radius];
  for (let k = 0; k < ids.length; k++) {
    if (!ids[k]) continue;
    let dim = 1;
    for (const offset of ambient) {
      const dz = depth[k + offset] - depth[k];
      if (dz > radius * 0.62 && dz < radius * 6) dim -= 0.075;
    }
    const i = k * 4;
    px[i] *= dim;
    px[i + 1] *= dim;
    px[i + 2] *= dim;
  }
  const temp = document.createElement("canvas");
  temp.width = W;
  temp.height = H;
  temp.getContext("2d").putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(temp, 0, 0, width, height);
  return canvas;
}
