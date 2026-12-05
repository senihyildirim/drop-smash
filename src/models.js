// Procedural models and textures: the crane and its ball, stone blocks,
// planks, vases, gem jars, the stone base and the ground. No model or image
// files.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { BALL_R, PALETTE } from './config.js';

const YELLOW = '#ffc21a';
const YELLOW_DARK = '#e09a00';
const STEEL = '#5d5a6b';
const CREAM = '#fff3dc';
const GRASS = '#7fd047';
const DIRT = '#d9a066';

export const DEPTH = 1.0; // how deep blocks and planks are along z

let environmentMap = null;
export function setEnvironmentMap(texture) {
  environmentMap = texture;
}

// ------------------------------------------------------------- helpers ----

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function lighten(color, amount) {
  return new THREE.Color(color).lerp(new THREE.Color('#ffffff'), amount);
}

export function darken(color, amount) {
  return new THREE.Color(color).lerp(new THREE.Color('#1a1626'), amount);
}

const css = (color) => `#${new THREE.Color(color).getHexString()}`;

function plastic(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    envMap: environmentMap,
    envMapIntensity: 0.35,
    ...extra,
  });
}

function matte(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, envMap: environmentMap, envMapIntensity: 0.15, ...extra });
}

function metal(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.6, envMap: environmentMap, envMapIntensity: 0.8, ...extra });
}

function shadowed(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// A canvas texture with something drawn on it, made once per key.
const textureCache = new Map();
function drawn(key, width, height, draw, repeat = null) {
  if (!textureCache.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    if (repeat) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    }
    textureCache.set(key, texture);
  }
  return textureCache.get(key);
}

// Sets the uvs of a box-like geometry so its texture is laid in world units
// (one repeat per `unit`), looking at each face from its own normal.
function worldUv(geometry, unit) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (nz >= nx && nz >= ny) uv.setXY(i, x / unit, y / unit);
    else if (ny >= nx) uv.setXY(i, x / unit, z / unit);
    else uv.setXY(i, z / unit, y / unit);
  }
  uv.needsUpdate = true;
  return geometry;
}

// --------------------------------------------------------------- blocks ----

function woodTexture() {
  return drawn(
    'wood',
    256,
    256,
    (ctx, W, H) => {
      const rng = mulberry32(7);
      ctx.fillStyle = PALETTE.wood;
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) {
        const y = rng() * H;
        const sway = (rng() - 0.5) * 8;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W * 0.3, y + sway, W * 0.7, y - sway, W, y);
        ctx.strokeStyle = rng() < 0.6 ? 'rgba(160, 90, 30, 0.22)' : 'rgba(255, 230, 180, 0.3)';
        ctx.lineWidth = 0.8 + rng() * 2;
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(rng() * W, rng() * H, 6 + rng() * 5, 3 + rng() * 2, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(140, 80, 30, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    },
    true,
  );
}

function stoneTexture() {
  return drawn(
    'stone',
    256,
    256,
    (ctx, W, H) => {
      const rng = mulberry32(3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(90, 80, 110, 0.08)' : 'rgba(255, 255, 255, 0.35)';
        ctx.beginPath();
        ctx.arc(rng() * W, rng() * H, 2 + rng() * 9, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    true,
  );
}

export function createStone(w, h, seed = 0) {
  const geometry = worldUv(new RoundedBoxGeometry(w, h, DEPTH, 3, 0.07), 1.2);
  const tint = new THREE.Color(PALETTE.stone).offsetHSL(0, 0, (mulberry32(seed + 11)() - 0.5) * 0.06);
  return shadowed(new THREE.Mesh(geometry, matte(tint, { map: stoneTexture(), roughness: 0.9 })));
}

export function createPlank(w, h) {
  const group = new THREE.Group();
  const geometry = worldUv(new RoundedBoxGeometry(w, h, DEPTH * 0.92, 3, 0.05), 1.6);
  group.add(shadowed(new THREE.Mesh(geometry, matte('#ffffff', { map: woodTexture(), roughness: 0.75 }))));
  // Nail heads near both ends.
  const nails = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const nail = new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10);
      nail.rotateX(Math.PI / 2);
      nail.translate(sx * (w / 2 - 0.16), 0, 0);
      nail.translate(0, 0, (DEPTH * 0.92) / 2 + 0.005);
      if (sz > 0) nails.push(nail);
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(nails), metal('#8d8798')));
  return group;
}

// -------------------------------------------------------------- targets ----

// A vase standing on its foot, centred on its middle height.
export function createVase(color, w, h) {
  const group = new THREE.Group();
  const r = w / 2;
  const profile = [
    [0, 0],
    [r * 0.55, 0],
    [r * 0.62, 0.04],
    [r * 0.95, 0.3],
    [r, 0.45],
    [r * 0.9, 0.62],
    [r * 0.55, 0.8],
    [r * 0.48, 0.88],
    [r * 0.62, 0.97],
    [r * 0.6, 1],
    [r * 0.46, 1],
  ].map(([x, y]) => new THREE.Vector2(x, y * h - h / 2));
  const body = new THREE.LatheGeometry(profile, 32);
  group.add(shadowed(new THREE.Mesh(body, plastic(color, { side: THREE.DoubleSide }))));
  // A cream band round the belly with a few dots on it.
  const band = new THREE.CylinderGeometry(r * 1.005, r * 0.985, h * 0.12, 32, 1, true);
  band.translate(0, h * 0.42 - h / 2, 0);
  group.add(new THREE.Mesh(band, plastic(CREAM, { side: THREE.DoubleSide })));
  const dots = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const dot = new THREE.SphereGeometry(0.03, 8, 6);
    dot.translate(Math.cos(a) * r * 1.0, h * 0.42 - h / 2, Math.sin(a) * r * 1.0);
    dots.push(dot);
  }
  group.add(new THREE.Mesh(mergeGeometries(dots), plastic(darken(color, 0.25))));
  return group;
}

// A glass jar with a brass lid and gems inside, centred on its middle height.
export function createJar(gemColor, w, h) {
  const group = new THREE.Group();
  const r = w / 2;
  const glassH = h * 0.8;
  const glass = new THREE.CylinderGeometry(r * 0.96, r, glassH, 28, 1, false);
  glass.translate(0, glassH / 2 - h / 2, 0);
  const glassMesh = new THREE.Mesh(
    glass,
    new THREE.MeshPhysicalMaterial({
      color: '#dff4ff',
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1,
      envMap: environmentMap,
      envMapIntensity: 1.1,
      depthWrite: false,
    }),
  );
  glassMesh.renderOrder = 2;
  glassMesh.castShadow = true;

  const lid = new THREE.CylinderGeometry(r * 0.86, r * 0.86, h * 0.14, 24);
  lid.translate(0, h / 2 - h * 0.1, 0);
  const lidMesh = shadowed(new THREE.Mesh(lid, metal('#f2c14e', { roughness: 0.3 })));
  const knob = new THREE.SphereGeometry(r * 0.24, 14, 10);
  knob.scale(1, 0.6, 1);
  knob.translate(0, h / 2 - h * 0.02, 0);
  const knobMesh = new THREE.Mesh(knob, metal('#f2c14e', { roughness: 0.3 }));

  // Gems in a little heap.
  const rng = mulberry32(Math.round(new THREE.Color(gemColor).getHex() / 97));
  const gems = [];
  const spots = [
    [-0.32, 0.18, 0.05],
    [0.3, 0.17, -0.08],
    [0.02, 0.2, 0.25],
    [0.0, 0.44, 0],
    [-0.12, 0.62, -0.1],
  ];
  for (const [gx, gy, gz] of spots) {
    const gem = new THREE.OctahedronGeometry(r * 0.38, 0);
    gem.scale(1, 1.25, 1);
    gem.rotateY(rng() * Math.PI);
    gem.rotateZ((rng() - 0.5) * 0.6);
    gem.translate(gx * r, gy * glassH - h / 2 + 0.04, gz * r);
    gems.push(gem);
  }
  const gemMat = new THREE.MeshPhysicalMaterial({
    color: gemColor,
    roughness: 0.15,
    metalness: 0.1,
    clearcoat: 1,
    flatShading: true,
    emissive: gemColor,
    emissiveIntensity: 0.18,
    envMap: environmentMap,
    envMapIntensity: 0.9,
  });
  group.add(new THREE.Mesh(mergeGeometries(gems), gemMat), lidMesh, knobMesh, glassMesh);
  return group;
}

// Little pieces a broken target flies apart into.
export function shardGeometry() {
  const g = new THREE.TetrahedronGeometry(0.11, 0);
  g.scale(1, 0.6, 1.3);
  return g;
}

export function gemGeometry() {
  const g = new THREE.OctahedronGeometry(0.1, 0);
  g.scale(1, 1.25, 1);
  return g;
}

export function gemMaterial(color) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, clearcoat: 1, flatShading: true, emissive: color, emissiveIntensity: 0.25, envMap: environmentMap, envMapIntensity: 0.9 });
}

export function shardMaterial(color) {
  return plastic(color, { transparent: true });
}

// ------------------------------------------------------------- the ball ----

export function createBall() {
  const group = new THREE.Group();
  const sphere = new THREE.SphereGeometry(BALL_R, 40, 28);
  group.add(shadowed(new THREE.Mesh(sphere, plastic(PALETTE.ball, { roughness: 0.3, clearcoat: 0.8 }))));
  // The shine stripe and the ring on top it hangs from.
  const band = new THREE.TorusGeometry(BALL_R * 0.995, 0.03, 8, 40);
  band.rotateX(Math.PI / 2);
  band.rotateZ(0.35);
  group.add(new THREE.Mesh(band, plastic(darken(PALETTE.ball, 0.3))));
  const cap = new THREE.CylinderGeometry(0.11, 0.15, 0.1, 16);
  cap.translate(0, BALL_R + 0.02, 0);
  const ring = new THREE.TorusGeometry(0.09, 0.03, 8, 20);
  ring.translate(0, BALL_R + 0.15, 0);
  group.add(shadowed(new THREE.Mesh(mergeGeometries([cap, ring]), metal(STEEL))));
  return group;
}

// ------------------------------------------------------------ the crane ----

function hazardTexture() {
  return drawn(
    'hazard',
    128,
    32,
    (ctx, W, H) => {
      ctx.fillStyle = YELLOW;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#2b2533';
      for (let i = -2; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 32, H);
        ctx.lineTo(i * 32 + 16, H);
        ctx.lineTo(i * 32 + 16 + H, 0);
        ctx.lineTo(i * 32 + H, 0);
        ctx.closePath();
        ctx.fill();
      }
    },
    true,
  );
}

// A lattice girder along x, `len` long: two chords and zigzag braces.
function girder(len, height, depth, color) {
  const parts = [];
  const chord = 0.12;
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const c = new THREE.BoxGeometry(len, chord, chord);
      c.translate(0, sy * (height / 2 - chord / 2), sz * (depth / 2 - chord / 2));
      parts.push(c);
    }
  }
  const bays = Math.max(1, Math.round(len / height));
  const bay = len / bays;
  const brace = Math.hypot(bay, height - chord);
  const angle = Math.atan2(height - chord, bay);
  for (let i = 0; i < bays; i++) {
    for (const sz of [-1, 1]) {
      const b = new THREE.BoxGeometry(brace, 0.07, 0.07);
      b.rotateZ(i % 2 ? angle : -angle);
      b.translate(-len / 2 + bay * (i + 0.5), 0, sz * (depth / 2 - chord / 2));
      parts.push(b);
    }
  }
  return new THREE.Mesh(mergeGeometries(parts), plastic(color, { roughness: 0.5 }));
}

// The crane: a mast on the left, the arm across the top, and the trolley
// that runs along it. Returns { group, trolley, cable, hook } so the scene
// can move the trolley and play out the cable.
export function createCrane({ armFrom, armTo, armY, mastX, groundY }) {
  const group = new THREE.Group();

  const mastH = armY - groundY + 0.6;
  const mast = girder(mastH, 0.7, 0.7, YELLOW);
  mast.rotation.z = Math.PI / 2;
  mast.position.set(mastX, groundY + mastH / 2, -0.9);
  shadowed(mast);

  const armLen = armTo - armFrom;
  const arm = girder(armLen, 0.55, 0.5, YELLOW);
  arm.position.set((armFrom + armTo) / 2, armY, 0);
  shadowed(arm);
  // A striped rail under the arm for the trolley.
  const rail = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.1, 0.5), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 }));
  rail.material.map = rail.material.map.clone();
  rail.material.map.repeat.set(armLen / 0.7, 1);
  rail.material.map.needsUpdate = true;
  rail.position.set((armFrom + armTo) / 2, armY - 0.32, 0);

  // The cab at the top of the mast.
  const cab = new THREE.Group();
  const cabBody = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.95, 1.0, 3, 0.1), plastic(YELLOW)));
  const glass = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.5, 0.06, 2, 0.03), plastic('#8fd3ff', { roughness: 0.1, envMapIntensity: 1 }));
  glass.position.set(0.12, 0.08, 0.5);
  const roof = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.14, 1.12, 2, 0.05), plastic(YELLOW_DARK)));
  roof.position.y = 0.52;
  cab.add(cabBody, glass, roof);
  cab.position.set(mastX, armY + 0.78, 0.05);

  // A counterweight block behind the mast end of the arm.
  const weight = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.7, 0.7, 2, 0.06), matte('#7b7489')));
  weight.position.set(armFrom + 0.35, armY - 0.62, -0.1);

  // The trolley: a little carriage on wheels with a pulley under it.
  const trolley = new THREE.Group();
  const carriage = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.3, 0.62, 2, 0.06), plastic('#ff8426')));
  const wheels = [];
  for (const sx of [-0.25, 0.25]) {
    const wheel = new THREE.CylinderGeometry(0.09, 0.09, 0.66, 14);
    wheel.rotateX(Math.PI / 2);
    wheel.translate(sx, 0.14, 0);
    wheels.push(wheel);
  }
  const wheelMesh = new THREE.Mesh(mergeGeometries(wheels), metal(STEEL));
  const pulley = new THREE.CylinderGeometry(0.13, 0.13, 0.16, 16);
  pulley.rotateX(Math.PI / 2);
  pulley.translate(0, -0.2, 0);
  trolley.add(carriage, wheelMesh, new THREE.Mesh(pulley, metal(STEEL)));
  trolley.position.set(0, armY - 0.52, 0);

  // The cable is a unit-long cylinder hanging down from the trolley; the
  // scene stretches it. The hook hangs at its end.
  const cableGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 8);
  cableGeo.translate(0, -0.5, 0);
  const cable = new THREE.Mesh(cableGeo, metal('#3a3644'));
  cable.position.y = -0.2;
  trolley.add(cable);
  const hook = new THREE.Group();
  const block = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.22, 0.22, 2, 0.04), plastic('#ff8426')));
  const shackle = new THREE.TorusGeometry(0.08, 0.03, 8, 16, Math.PI);
  shackle.rotateZ(Math.PI);
  shackle.translate(0, -0.13, 0);
  hook.add(block, new THREE.Mesh(shackle, metal(STEEL)));
  trolley.add(hook);

  group.add(mast, arm, rail, cab, weight, trolley);
  return { group, trolley, cable, hook };
}

// -------------------------------------------------------- base & ground ----

function brickTexture() {
  return drawn(
    'brick',
    256,
    128,
    (ctx, W, H) => {
      const rng = mulberry32(5);
      ctx.fillStyle = '#a99fb6';
      ctx.fillRect(0, 0, W, H);
      const rows = 4;
      const rh = H / rows;
      for (let r = 0; r < rows; r++) {
        const bw = W / 4;
        const off = r % 2 ? bw / 2 : 0;
        for (let c = -1; c < 5; c++) {
          const x = c * bw + off;
          ctx.fillStyle = css(new THREE.Color('#cfc6da').offsetHSL(0, 0, (rng() - 0.5) * 0.08));
          ctx.beginPath();
          ctx.roundRect(x + 3, r * rh + 3, bw - 6, rh - 6, 5);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillRect(x + 6, r * rh + 5, bw - 14, 3);
        }
      }
    },
    true,
  );
}

// The stone base the structures stand on; its top is at y = 0.
export function createBase(w, h) {
  const group = new THREE.Group();
  const geometry = worldUv(new RoundedBoxGeometry(w, h, DEPTH + 0.8, 3, 0.08), 1.6);
  const body = new THREE.Mesh(geometry, matte('#ffffff', { map: brickTexture(), roughness: 0.9 }));
  body.position.y = -h / 2;
  group.add(shadowed(body));
  // A paler slab along the top edge.
  const cap = shadowed(new THREE.Mesh(new RoundedBoxGeometry(w + 0.16, 0.12, DEPTH + 0.96, 2, 0.04), matte('#e4ddeb')));
  cap.position.y = -0.06;
  group.add(cap);
  return group;
}

// Grass in front and behind, sand where pieces land, a few cones.
export function createGround(y) {
  const group = new THREE.Group();
  const sand = new THREE.Mesh(new RoundedBoxGeometry(30, 1.2, 6, 2, 0.1), matte(DIRT, { roughness: 0.95 }));
  sand.position.set(0, y - 0.6, 0);
  sand.receiveShadow = true;
  const grass = new THREE.Mesh(new RoundedBoxGeometry(30, 1.3, 2.2, 2, 0.12), matte(GRASS));
  grass.position.set(0, y - 0.6, 3.6);
  grass.receiveShadow = true;
  group.add(sand, grass);

  const cone = (x, z, s) => {
    const c = new THREE.Group();
    const body = new THREE.ConeGeometry(0.28 * s, 0.75 * s, 20);
    body.translate(0, 0.375 * s + 0.06 * s, 0);
    const stripe = new THREE.CylinderGeometry(0.155 * s, 0.2 * s, 0.13 * s, 20, 1, true);
    stripe.translate(0, 0.42 * s, 0);
    const foot = new RoundedBoxGeometry(0.66 * s, 0.08 * s, 0.66 * s, 2, 0.02);
    foot.translate(0, 0.04 * s, 0);
    c.add(shadowed(new THREE.Mesh(body, plastic('#ff7a2a'))));
    c.add(new THREE.Mesh(stripe, plastic('#ffffff', { side: THREE.DoubleSide })));
    c.add(shadowed(new THREE.Mesh(foot, plastic('#ff7a2a'))));
    c.position.set(x, y, z);
    return c;
  };
  group.add(cone(-4.4, 1.2, 1), cone(4.5, 0.9, 1.1), cone(3.9, 2.1, 0.8));
  return group;
}

// The dashed guide under the ball: one small round dot, instanced.
export function guideDot() {
  return new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }));
}

export function guideRing() {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
  ring.renderOrder = 5;
  return ring;
}

