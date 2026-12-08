// Generation de petits modeles 3D de test (GLB, STL ASCII, OBJ), sans dependance.
const fs = require('fs');

/** Pave [x0,x1]x[y0,y1]x[z0,z1] : positions, normales, indices (24 sommets). */
function box([x0, y0, z0], [x1, y1, z1]) {
  const faces = [
    [
      [1, 0, 0],
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
    ],
    [
      [-1, 0, 0],
      [
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
        [x0, y0, z0],
      ],
    ],
    [
      [0, 1, 0],
      [
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ],
    ],
    [
      [0, -1, 0],
      [
        [x0, y0, z1],
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
      ],
    ],
    [
      [0, 0, 1],
      [
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
        [x0, y0, z1],
      ],
    ],
    [
      [0, 0, -1],
      [
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y0, z0],
      ],
    ],
  ];
  const pos = [];
  const nor = [];
  const idx = [];
  faces.forEach(([n, quad], f) => {
    for (const p of quad) {
      pos.push(...p);
      nor.push(...n);
    }
    const b = f * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return { pos, nor, idx };
}

/**
 * GLB : une primitive par pave, materiau PBR colore.
 * parts : [{ min:[x,y,z], max:[x,y,z], color:[r,g,b] }]
 */
function glb(file, parts) {
  const bins = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const primitives = [];
  const push = (buf, target) => {
    const pad = (4 - (buf.length % 4)) % 4;
    const b = Buffer.concat([buf, Buffer.alloc(pad)]);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target });
    bins.push(b);
    offset += b.length;
    return bufferViews.length - 1;
  };
  parts.forEach((part, i) => {
    const g = box(part.min, part.max);
    const pv = push(Buffer.from(new Float32Array(g.pos).buffer), 34962);
    const nv = push(Buffer.from(new Float32Array(g.nor).buffer), 34962);
    const iv = push(Buffer.from(new Uint16Array(g.idx).buffer), 34963);
    accessors.push(
      { bufferView: pv, componentType: 5126, count: 24, type: 'VEC3', min: part.min, max: part.max },
      { bufferView: nv, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: iv, componentType: 5123, count: 36, type: 'SCALAR' },
    );
    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: [...part.color, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.8,
      },
    });
    primitives.push({ attributes: { POSITION: i * 3, NORMAL: i * 3 + 1 }, indices: i * 3 + 2, material: i });
  });
  const bin = Buffer.concat(bins);
  const json = {
    asset: { version: '2.0', generator: 'onlineboard-e2e' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'root' }],
    meshes: [{ primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };
  let jbuf = Buffer.from(JSON.stringify(json));
  jbuf = Buffer.concat([jbuf, Buffer.alloc((4 - (jbuf.length % 4)) % 4, 0x20)]);
  const total = 12 + 8 + jbuf.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jbuf.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([header, jh, jbuf, bh, bin]));
  return file;
}

/** STL ASCII d'une pyramide (Z vers le haut). */
function stlPyramid(file) {
  const a = [-1, -1, 0];
  const b = [1, -1, 0];
  const c = [1, 1, 0];
  const d = [-1, 1, 0];
  const t = [0, 0, 2];
  const tris = [
    [a, c, b],
    [a, d, c],
    [a, b, t],
    [b, c, t],
    [c, d, t],
    [d, a, t],
  ];
  const lines = ['solid pyramide'];
  for (const tri of tris) {
    lines.push('  facet normal 0 0 0', '    outer loop');
    for (const v of tri) lines.push(`      vertex ${v.join(' ')}`);
    lines.push('    endloop', '  endfacet');
  }
  lines.push('endsolid pyramide');
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

/** OBJ d'un totem (deux paves). */
function objTotem(file) {
  const out = ['# totem'];
  let base = 1;
  for (const [min, max] of [
    [
      [-0.5, 0, -0.5],
      [0.5, 2, 0.5],
    ],
    [
      [-0.8, 2, -0.3],
      [0.8, 2.4, 0.3],
    ],
  ]) {
    const g = box(min, max);
    for (let i = 0; i < g.pos.length; i += 3) out.push(`v ${g.pos[i]} ${g.pos[i + 1]} ${g.pos[i + 2]}`);
    for (let i = 0; i < g.idx.length; i += 3)
      out.push(`f ${g.idx[i] + base} ${g.idx[i + 1] + base} ${g.idx[i + 2] + base}`);
    base += 24;
  }
  fs.writeFileSync(file, out.join('\n'));
  return file;
}

const STONE = [0.42, 0.4, 0.36];
const DARK = [0.22, 0.21, 0.2];
const MOSS = [0.24, 0.42, 0.33];

/** Crypte 10 x 10 : dalle, murs (ouverture au sud), estrade haute au nord-est, piliers. */
function crypt(file) {
  return glb(file, [
    { min: [-5, 0, -5], max: [5, 0.05, 5], color: DARK },
    { min: [-5, 0, -5], max: [5, 1.6, -4.6], color: STONE },
    { min: [-5, 0, -5], max: [-4.6, 1.6, 5], color: STONE },
    { min: [4.6, 0, -5], max: [5, 1.6, 5], color: STONE },
    { min: [-5, 0, 4.6], max: [-1, 1.6, 5], color: STONE },
    { min: [1, 0, 4.6], max: [5, 1.6, 5], color: STONE },
    { min: [2, 0, -4.6], max: [4.6, 0.75, -2], color: MOSS },
    { min: [-2.6, 0, -0.6], max: [-1.8, 1.6, 0.2], color: STONE },
    { min: [1.8, 0, 1.4], max: [2.6, 1.6, 2.2], color: STONE },
  ]);
}

function figure(file, color) {
  return glb(file, [
    { min: [-0.3, 0, -0.2], max: [0.3, 1.1, 0.2], color },
    { min: [-0.22, 1.1, -0.2], max: [0.22, 1.5, 0.2], color: [0.85, 0.75, 0.6] },
    { min: [-0.55, 0.6, -0.08], max: [0.55, 0.75, 0.08], color },
  ]);
}

module.exports = { glb, crypt, figure, stlPyramid, objTotem };
