import * as pc from 'playcanvas';
import './style.css';

/* SuperEvolutionGame — Zellphase (Spore-inspiriert, eigenständig) */

type Diet = 'herbivore' | 'omnivore' | 'carnivore';
type UpgradeKey = 'speed' | 'jaw' | 'claw' | 'spike' | 'shell' | 'sense' | 'filter' | 'toxin' | 'jet' | 'regen';
type FoodKind = 'plant' | 'meat' | 'algae';
interface Food { entity: pc.Entity; kind: FoodKind; x: number; z: number; phase: number }
interface Creature { entity: pc.Entity; x: number; z: number; vx: number; vz: number; size: number; hp: number; phase: number; biteCd: number; giant?: boolean; poison?: number; dart?: boolean }
interface Particle { entity: pc.Entity; vx: number; vy: number; vz: number; life: number }

const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>('#' + id)!;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const WORLD = 32;

const canvas = $<HTMLCanvasElement>('spore-canvas');
/* SuperSpore-Grafik: scharfes Bild, tiefe Wasser-Stimmung, weiche Schatten */
const app = new pc.Application(canvas, { graphicsDeviceOptions: { antialias: true, alpha: true, powerPreference: 'high-performance' } });
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
app.scene.ambientLight = new pc.Color(.22, .48, .55);

const camera = new pc.Entity('Camera');
camera.addComponent('camera', { clearColor: new pc.Color(0, 0, 0, 0), fov: 52, farClip: 260, nearClip: .1 });
camera.camera!.toneMapping = pc.TONEMAP_ACES;
camera.camera!.gammaCorrection = pc.GAMMA_SRGB;
app.scene.exposure = 1.12;
const fog = new pc.FogParams();
fog.type = pc.FOG_EXP2;
fog.color = new pc.Color(.03, .16, .25);
fog.density = .017;
camera.camera!.fog = fog;
app.root.addChild(camera);
const sun = new pc.Entity('Sun');
sun.addComponent('light', { type: 'directional', color: new pc.Color(.55, .95, .9), intensity: 2.4, castShadows: true, shadowResolution: 2048, shadowDistance: 55, shadowBias: .12 });
sun.light!.normalOffsetBias = .05;
sun.setEulerAngles(52, 28, 0);
app.root.addChild(sun);
const fill = new pc.Entity('Fill');
fill.addComponent('light', { type: 'omni', color: new pc.Color(.1, .5, .65), intensity: 2.6, range: 80 });
fill.setPosition(-10, 9, 4);
app.root.addChild(fill);
const rim = new pc.Entity('Magenta rim');
rim.addComponent('light', { type: 'directional', color: new pc.Color(.6, .3, .65), intensity: .8 });
rim.setEulerAngles(-30, -120, 0);
app.root.addChild(rim);
const playerGlow = new pc.Entity('Player glow');
playerGlow.addComponent('light', { type: 'omni', color: new pc.Color(.3, .95, .85), intensity: 2, range: 15 });
app.root.addChild(playerGlow);

function material(hex: string, em = 0, opacity = 1): pc.StandardMaterial {
  const n = parseInt(hex.slice(1), 16);
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  m.emissive = m.diffuse.clone();
  m.emissiveIntensity = em;
  m.opacity = opacity;
  if (opacity < 1) { m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
  /* Glänzende, nasse Haut statt matter Fläche */
  m.metalness = .08;
  m.gloss = .72;
  m.specular = new pc.Color(.55, .7, .72);
  m.gloss = .8;
  m.enableGGXSpecular = true;
  m.update();
  return m;
}
function prim(type: 'box' | 'cone' | 'sphere' | 'torus' | 'cylinder', name: string, parent: pc.Entity, pos: [number, number, number], scale: [number, number, number], mat: pc.StandardMaterial): pc.Entity {
  const e = new pc.Entity(name);
  e.addComponent('render', { type, material: mat });
  /* Transparente Deko (Lichtstrahlen, Nebel, Halos) darf keine Schatten werfen */
  if (mat.opacity < 1) e.render!.castShadows = false;
  e.setLocalPosition(pos[0], pos[1], pos[2]);
  e.setLocalScale(scale[0], scale[1], scale[2]);
  parent.addChild(e);
  return e;
}
const sphere = (n: string, p: pc.Entity, pos: [number, number, number], s: [number, number, number], m: pc.StandardMaterial) => prim('sphere', n, p, pos, s, m);
const cone = (n: string, p: pc.Entity, pos: [number, number, number], s: [number, number, number], m: pc.StandardMaterial) => prim('cone', n, p, pos, s, m);

const floorMat = material('#0a4a58'), plantMat = material('#178a6b', .3), glowMat = material('#63f4d8', 2),
  plantFoodMat = material('#a4ff79', 2.2), meatMat = material('#ff7a6b', 1.6), predMat = material('#d95765', .45),
  playerMat = material('#0fbfae', .35, .97), nucleusMat = material('#d8fff2', 1.3), boneMat = material('#f4ecd8', .25),
  eyeMat = material('#ffffff', .7), pupilMat = material('#06222e', .2), mateMat = material('#f28ac2', .8, .94),
  bubbleMat = material('#bffcff', .9, .35), rayMat = material('#9ff5e4', .8, .045);

/* ---------- Welt: Meeresboden, Kelp, Lichtstrahlen, Plankton ---------- */
/* Prozeduraler Sand mit Kaustik-Lichtmustern — kein externes Asset nötig */
function seabedTexture(): pc.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d5462'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = `rgba(${140 + Math.random() * 90 | 0},${210 + Math.random() * 40 | 0},200,${Math.random() * .16})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6);
  }
  g.strokeStyle = 'rgba(150,255,235,.07)'; g.lineWidth = 1;
  for (let i = 0; i < 46; i++) {
    g.beginPath();
    const x = Math.random() * 512, y = Math.random() * 512, r = 6 + Math.random() * 18;
    g.arc(x, y, r, Math.random() * 6, Math.random() * 3 + 1.2);
    g.stroke();
  }
  const tex = new pc.Texture(app.graphicsDevice, { format: pc.PIXELFORMAT_RGBA8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT });
  tex.setSource(c); tex.upload();
  return tex;
}
const floorTex = seabedTexture();
floorMat.diffuseMap = floorTex; floorMat.emissiveMap = floorTex; floorMat.diffuseMapTiling = new pc.Vec2(10, 10); floorMat.emissiveMapTiling = new pc.Vec2(10, 10); floorMat.emissive = new pc.Color(.25, .55, .6); floorMat.emissiveIntensity = .14; floorMat.gloss = .45; floorMat.update();
/* Wasseroberfläche weit oben — helle, lebendige Decke statt leerer Himmel */
const surfaceMat = material('#7fe8ff', .7, .16);
const waterSurface = prim('box', 'Water surface', app.root, [0, 17, 0], [130, .12, 130], surfaceMat);
waterSurface.enabled = false;
const surfaceGlow = prim('sphere', 'Surface glow disc', app.root, [0, 16.2, 0], [20, .3, 20], material('#bffcff', 1.1, .08));
surfaceGlow.enabled = false;
prim('box', 'Seabed', app.root, [0, -5.8, 0], [110, 1, 110], floorMat);
const kelps: { e: pc.Entity; phase: number }[] = [];
for (let i = 0; i < 60; i++) {
  const x = rand(-40, 40), z = rand(-40, 40), h = rand(1.2, 4.4);
  const stem = sphere('Kelp', app.root, [x, -5 + h * .4, z], [.13, h, .13], plantMat);
  sphere('Kelp crown', app.root, [x, -5 + h * .85, z], [.5, .34, .5], glowMat);
  kelps.push({ e: stem, phase: rand(0, 6) });
}
for (let i = 0; i < 13; i++) {
  const ray = cone('Light ray', app.root, [rand(-34, 34), 6, rand(-34, 34)], [rand(1.4, 3.2), 28, rand(1.4, 3.2)], rayMat);
  ray.setEulerAngles(180, 0, rand(-9, 9));
}
const plankton: pc.Entity[] = [];
for (let i = 0; i < 190; i++) plankton.push(sphere('Plankton', app.root, [rand(-42, 42), rand(-4, 9), rand(-42, 42)], [rand(.03, .075), rand(.03, .075), rand(.03, .075)], glowMat));
const bubbles: pc.Entity[] = [];
for (let i = 0; i < 52; i++) { const s = rand(.06, .22); bubbles.push(sphere('Bubble', app.root, [rand(-36, 36), rand(-5, 8), rand(-36, 36)], [s, s, s], bubbleMat)); }

/* ---------- Dekor: Felsen, Korallen, Kristalle, Seesterne, Quallen, Fischschwarm ---------- */
const rockMat = material('#2c4a5e'), rockMat2 = material('#3a5a6b');
for (let i = 0; i < 34; i++) {
  const sc = rand(.7, 2.6);
  const rock = sphere('Rock', app.root, [rand(-42, 42), -5.4 + sc * .25, rand(-42, 42)], [sc, sc * rand(.45, .75), sc * rand(.7, 1.1)], i % 2 ? rockMat : rockMat2);
  rock.setEulerAngles(rand(-14, 14), rand(0, 360), rand(-14, 14));
}
const coralColors = ['#ff7a9e', '#ff9e5e', '#c77dff', '#ff5e7a', '#ffb86b'];
for (let i = 0; i < 26; i++) {
  const x = rand(-40, 40), z = rand(-40, 40), mat = material(coralColors[i % 5], .55);
  const branches = 3 + Math.floor(rand(0, 3));
  for (let b = 0; b < branches; b++) {
    const h = rand(.8, 2.1);
    const branch = cone('Coral', app.root, [x + rand(-.5, .5), -5 + h / 2, z + rand(-.5, .5)], [.16, h, .16], mat);
    branch.setEulerAngles(rand(-24, 24), 0, rand(-24, 24));
    sphere('Coral tip', app.root, [x + rand(-.6, .6), -5 + h, z + rand(-.6, .6)], [.14, .14, .14], material('#ffe3f4', 1.6));
  }
  sphere('Anemone', app.root, [x, -4.85, z], [.42, .3, .42], mat);
}
for (let i = 0; i < 18; i++) {
  const x = rand(-40, 40), z = rand(-40, 40);
  const mat = material(i % 2 ? '#4dd8ff' : '#b388ff', 1.9, .85);
  for (let k = 0; k < 3; k++) {
    const h = rand(.7, 1.9);
    const crystal = cone('Crystal', app.root, [x + rand(-.4, .4), -5 + h / 2, z + rand(-.4, .4)], [.2, h, .2], mat);
    crystal.setEulerAngles(rand(-18, 18), 0, rand(-18, 18));
  }
}
for (let i = 0; i < 14; i++) {
  const x = rand(-38, 38), z = rand(-38, 38), mat = material(i % 2 ? '#ffb86b' : '#ff8fab', .5);
  for (let arm = 0; arm < 5; arm++) {
    const a = arm / 5 * Math.PI * 2;
    const limb = cone('Starfish arm', app.root, [x + Math.cos(a) * .32, -4.92, z + Math.sin(a) * .32], [.13, .55, .13], mat);
    const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(Math.sin(a), 0, -Math.cos(a)), 90);
    limb.setLocalRotation(q);
  }
  sphere('Starfish center', app.root, [x, -4.9, z], [.2, .1, .2], mat);
}
interface Jelly { entity: pc.Entity; x: number; z: number; phase: number; tentacles: pc.Entity[] }
const jellies: Jelly[] = [];
for (let i = 0; i < 7; i++) {
  const e = new pc.Entity('Jellyfish');
  const mat = material(i % 2 ? '#f2a7ff' : '#8ad8ff', 1.1, .42);
  sphere('Dome', e, [0, 0, 0], [.75, .6, .75], mat);
  sphere('Inner glow', e, [0, -.08, 0], [.4, .34, .4], material('#ffffff', 1.8, .55));
  const tentacles: pc.Entity[] = [];
  for (let t = 0; t < 7; t++) {
    const a = t / 7 * Math.PI * 2;
    tentacles.push(prim('cylinder', 'Tentacle', e, [Math.cos(a) * .45, -.85, Math.sin(a) * .45], [.045, 1.5, .045], mat));
  }
  app.root.addChild(e);
  jellies.push({ entity: e, x: rand(-34, 34), z: rand(-34, 34), phase: rand(0, 6), tentacles });
}
const fishSchool: pc.Entity[] = [];
for (let i = 0; i < 26; i++) {
  const e = new pc.Entity('Fish');
  const mat = material(i % 3 ? '#7ad4ff' : '#ffd97a', .9);
  sphere('Fish body', e, [0, 0, 0], [.09, .11, .3], mat);
  const tail = cone('Fish tail', e, [0, 0, -.34], [.16, .3, .05], mat);
  tail.setEulerAngles(-90, 0, 0);
  app.root.addChild(e);
  fishSchool.push(e);
}
/* Weiche Bodenschatten unter den Kreaturen */
const shadowMat = material('#010a12', 0, .42);
function blobShadow(scale: number): pc.Entity {
  return sphere('Blob shadow', app.root, [0, -4.88, 0], [scale, .06, scale], shadowMat);
}
const playerShadow = blobShadow(1.1);

/* ---------- Spielerzelle mit sichtbaren Mutations-Teilen ---------- */
function buildCell(mat: pc.StandardMaterial, nucleus: pc.StandardMaterial): pc.Entity {
  const cell = new pc.Entity('Cell');
  sphere('Membrane', cell, [0, 0, 0], [.82, .74, .82], mat);
  sphere('Nucleus', cell, [.1, .08, .05], [.36, .36, .36], nucleus);
  sphere('Vacuole', cell, [-.36, -.18, .26], [.17, .14, .17], material('#8affd5', .9));
  sphere('Organelle', cell, [.34, -.24, -.2], [.13, .13, .13], material('#ffe69a', .9));
  sphere('Organelle', cell, [-.2, .3, -.3], [.11, .11, .11], material('#a5ffe9', .9));
  app.root.addChild(cell);
  return cell;
}
const player = buildCell(playerMat, nucleusMat);
const membrane = player.children[0] as pc.Entity;
/* SuperSpore-Look: schillernde Hülle, innerer Kern-Glow, weiche Außen-Aura */
const aura = sphere('Aura', player, [0, 0, 0], [1.02, .94, 1.02], material('#5ff2d2', 1.7, .18));
sphere('Highlight', player, [-.3, .42, .55], [.2, .12, .08], material('#ffffff', 2.2, .8));
const nucleusMesh = player.children[1] as pc.Entity;
const nucleusCore = sphere('Nucleus core', player, [.1, .08, .05], [.16, .16, .16], material('#ffffff', 2.4, .95));
const organelles: pc.Entity[] = [];
for (let i = 0; i < 7; i++) {
  const a = i / 7 * Math.PI * 2;
  organelles.push(sphere('Orbit organelle', player, [Math.cos(a) * .48, Math.sin(i * 2.1) * .3, Math.sin(a) * .48], [.09, .09, .09], material(i % 2 ? '#ffe69a' : '#8affd5', 1.6, .9)));
}
const rimShell = sphere('Iridescent shell', player, [0, 0, 0], [.88, .8, .88], material('#7af5ff', .45, .05));
rimShell.enabled = true;
/* Kleine Bläschen direkt an der Zelle */
const cellBubbles: pc.Entity[] = [];
for (let i = 0; i < 8; i++) cellBubbles.push(sphere('Cell bubble', player, [rand(-.7, .7), rand(-.5, .6), rand(-.7, .7)], [rand(.06, .13), rand(.06, .13), rand(.06, .13)], bubbleMat));

const cilia: pc.Entity[] = [];
for (let i = 0; i < 20; i++) cilia.push(sphere('Cilium', player, [0, 0, 0], [.1, .1, .3], glowMat));
const flagella: pc.Entity[] = [];
for (let i = -1; i <= 1; i++) {
  const f = cone('Flagellum', player, [i * .3, 0, -1.05], [.13, 1, .13], glowMat);
  f.setEulerAngles(-90, 0, i * 14);
  flagella.push(f);
}
const eyes: pc.Entity[] = [];
for (const side of [-1, 1]) {
  const eye = new pc.Entity('Eye');
  eye.setLocalPosition(side * .34, .34, .62);
  sphere('Eyeball', eye, [0, 0, 0], [.17, .17, .17], eyeMat);
  sphere('Pupil', eye, [0, .02, .13], [.08, .08, .08], pupilMat);
  player.addChild(eye);
  eyes.push(eye);
}
const teeth: pc.Entity[] = [];
for (let i = 0; i < 6; i++) {
  const a = (i / 5 - .5) * 1.5;
  const t = cone('Tooth', player, [Math.sin(a) * .42, -.18, .78], [.09, .34, .09], boneMat);
  t.setEulerAngles(90, 0, 0);
  teeth.push(t);
}
const claws: pc.Entity[] = [];
for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
  const c = cone('Claw', player, [side * (.55 + i * .14), -.1 - i * .08, .62 - i * .1], [.1, .5, .1], boneMat);
  c.setEulerAngles(72, 0, side * -24);
  claws.push(c);
}
const spikes: pc.Entity[] = [];
for (let i = 0; i < 12; i++) {
  const a = i / 12 * Math.PI * 2;
  const s = cone('Spike', player, [Math.cos(a) * .82, Math.sin(a * 2) * .18, Math.sin(a) * .82], [.13, .55, .13], boneMat);
  const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(Math.sin(a), 0, -Math.cos(a)), 90);
  s.setLocalRotation(q);
  spikes.push(s);
}
const shellPlates: pc.Entity[] = [];
for (let i = 0; i < 10; i++) {
  const a = i / 10 * Math.PI * 2;
  const p = sphere('Shell plate', player, [Math.cos(a) * .7, .34, Math.sin(a) * .7], [.3, .14, .3], material('#a9d8d2', .5));
  shellPlates.push(p);
}
const filterRing: pc.Entity[] = [];
for (let i = 0; i < 10; i++) {
  const a = i / 10 * Math.PI * 2;
  filterRing.push(sphere('Filter', player, [Math.cos(a) * .36, Math.sin(a) * .36 - .05, .8], [.09, .09, .09], plantFoodMat));
}

const toxinSpikes: pc.Entity[] = [];
for (let i = 0; i < 6; i++) {
  const a = i / 6 * Math.PI * 2 + .4;
  const s = cone('Toxin spike', player, [Math.cos(a) * .6, .45, Math.sin(a) * .6], [.1, .4, .1], material('#c084fc', 1.2));
  const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(Math.sin(a), 0, -Math.cos(a)), 55);
  s.setLocalRotation(q);
  toxinSpikes.push(s);
}
const jetFins: pc.Entity[] = [];
for (const side of [-1, 1]) {
  const fin = sphere('Jet fin', player, [side * .85, -.1, -.45], [.55, .1, .7], material('#ffb86b', .9, .9));
  fin.setEulerAngles(0, side * -18, side * 12);
  jetFins.push(fin);
  sphere('Jet nozzle', player, [side * .55, -.15, -.8], [.14, .14, .3], material('#ffd97a', 1.4, .9));
}
const regenCore = sphere('Regen core', player, [0, .55, -.15], [.2, .2, .2], material('#7dff9a', 1.6, .9));
const regenRing = prim('torus', 'Regen ring', player, [0, .55, -.15], [.34, .34, .34], material('#b6ffce', 1.2, .7));
regenRing.setEulerAngles(90, 0, 0);

const mate = buildCell(mateMat, material('#ffe3f4', 1.2));
mate.enabled = false;
sphere('Heart', mate, [0, 1.05, 0], [.22, .22, .22], material('#ff6fae', 1.8));

/* ---------- Zustand ---------- */
const upgrades: Record<UpgradeKey, number> = { speed: 0, jaw: 0, claw: 0, spike: 0, shell: 0, sense: 0, filter: 0, toxin: 0, jet: 0, regen: 0 };
let diet: Diet = 'omnivore';
let px = 0, pz = 0, vx = 0, vz = 0, yaw = 0;
let health = 100, energy = 80, growth = 0, dna = 3, generation = 1, population = 18;
let started = false, paused = false, elapsed = 0, noticeTimer = 0, hudTimer = 0, saveTimer = 0;
let ramCd = 0, combo = 0, comboTimer = 0, invuln = 0, hurtFlash = 0, shake = 0, mateActive = false, mateX = 0, mateZ = 0, heartTimer = 0;
/* Statistik + Meilensteine (im selben Save-Key, rückwärtskompatibel) */
interface Stats { eaten: number; preyEaten: number; kills: number; deaths: number; mutations: number; bestCombo: number; playSec: number }
const stats: Stats = { eaten: 0, preyEaten: 0, kills: 0, deaths: 0, mutations: 0, bestCombo: 0, playSec: 0 };
const milestonesDone = new Set<string>();
/* Tiefenzonen: 0 Licht, 1 Kelp, 2 Tiefe — je nach Distanz zum Zentrum */
let zone = 0, zoneHintShown = false;
const zoneName = () => zone === 0 ? '☀️ Lichtzone' : zone === 1 ? '🌿 Kelpzone' : '🌑 Tiefenzone';
/* Algenblüte: seltenes Event, viele Pflanzen */
let bloomActive = false, bloomTimer = 45, bloomLeft = 0;
const playerSize = () => clamp(.78 + (generation - 1) * .14 + growth / 420, .78, 1.9);
const stageName = () => ['URZELLE', 'VIELZELLER', 'LARVE', 'MEERESWESEN', 'FAST AN LAND'][clamp(generation - 1, 0, 4)];
const dietName = () => diet === 'herbivore' ? '🌿 Pflanzenfresser' : diet === 'carnivore' ? '🦷 Fleischfresser' : '🌀 Allesfresser';

function refreshParts(): void {
  cilia.forEach((c, i) => { c.enabled = i < 8 + upgrades.speed * 4; });
  flagella.forEach((f, i) => {
    f.enabled = upgrades.speed > 0;
    const len = .7 + upgrades.speed * .45;
    f.setLocalScale(.13, len, .13);
    f.setLocalPosition((i - 1) * .3, 0, -.8 - len / 2);
  });
  eyes.forEach(e => { e.enabled = upgrades.sense > 0; const s = .8 + upgrades.sense * .3; e.setLocalScale(s, s, s); });
  teeth.forEach(t => { t.enabled = upgrades.jaw > 0; const s = .7 + upgrades.jaw * .35; t.setLocalScale(.09 * s, .34 * s, .09 * s); });
  claws.forEach(c => { c.enabled = upgrades.claw > 0; const s = .65 + upgrades.claw * .4; c.setLocalScale(.1 * s, .5 * s, .1 * s); });
  spikes.forEach((s, i) => { s.enabled = upgrades.spike > 0 && i < 4 + upgrades.spike * 4; const k = .7 + upgrades.spike * .3; s.setLocalScale(.13 * k, .55 * k, .13 * k); });
  shellPlates.forEach((p, i) => { p.enabled = upgrades.shell > 0 && i < 4 + upgrades.shell * 3; });
  filterRing.forEach(f => { f.enabled = upgrades.filter > 0; const s = .8 + upgrades.filter * .3; f.setLocalScale(.09 * s, .09 * s, .09 * s); });
  toxinSpikes.forEach(s => { s.enabled = upgrades.toxin > 0; const k = .75 + upgrades.toxin * .3; s.setLocalScale(.1 * k, .4 * k, .1 * k); });
  jetFins.forEach(f => { f.enabled = upgrades.jet > 0; const k = .8 + upgrades.jet * .25; f.setLocalScale(.55 * k, .1 * k, .7 * k); });
  regenCore.enabled = upgrades.regen > 0; regenRing.enabled = upgrades.regen > 0;
  if (upgrades.regen > 0) { const k = .8 + upgrades.regen * .3; regenCore.setLocalScale(.2 * k, .2 * k, .2 * k); }
}

/* ---------- Nahrung, Beute, Räuber ---------- */
const foods: Food[] = [];
function spawnFood(f: Food): void {
  do { f.x = rand(-WORLD, WORLD); f.z = rand(-WORLD, WORLD); } while (Math.hypot(f.x - px, f.z - pz) < 6);
}
for (let i = 0; i < 48; i++) {
  const kind: FoodKind = i < 28 ? 'plant' : 'meat';
  const e = new pc.Entity(kind);
  if (kind === 'plant') { sphere('Plant food', e, [0, 0, 0], [.2, .26, .2], plantFoodMat); sphere('Leaf', e, [.14, .16, 0], [.12, .18, .06], plantMat); sphere('Sparkle', e, [-.1, .2, .12], [.07, .07, .07], material('#eaffd0', 2.4, .9)); sphere('Halo', e, [0, 0, 0], [.36, .36, .36], material('#a4ff79', 1.6, .16)); }
  else { sphere('Meat', e, [0, 0, 0], [.24, .18, .24], meatMat); sphere('Meat chunk', e, [.16, .1, .08], [.13, .13, .13], material('#ffb3a7', 1.2)); sphere('Sparkle', e, [-.12, .14, .1], [.07, .07, .07], material('#ffe3d9', 2.2, .9)); sphere('Halo', e, [0, 0, 0], [.4, .4, .4], material('#ff7a6b', 1.4, .16)); }
  app.root.addChild(e);
  const f: Food = { entity: e, kind, x: 0, z: 0, phase: rand(0, 6) };
  spawnFood(f);
  foods.push(f);
}
const preyColors = ['#ffd97a', '#ffb86b', '#c3f584', '#8ad8ff'];
const prey: Creature[] = [];
for (let i = 0; i < 14; i++) {
  const size = rand(.34, .62);
  const e = new pc.Entity('Prey cell');
  sphere('Body', e, [0, 0, 0], [size, size * .85, size * 1.15], material(preyColors[i % 4], .6, .94));
  sphere('Nucleus', e, [0, .05, .1], [size * .42, size * .42, size * .42], nucleusMat);
  sphere('Eye', e, [size * .4, size * .4, size * .8], [.07, .07, .07], eyeMat);
  sphere('Eye shine', e, [size * .46, size * .48, size * .88], [.035, .035, .035], material('#ffffff', 2.2, .9));
  sphere('Glow belly', e, [0, -size * .3, size * .25], [size * .55, size * .4, size * .7], material(preyColors[(i + 1) % 4], .8, .5));
  const finL = sphere('Fin', e, [-size * .85, 0, -size * .2], [size * .5, size * .12, size * .35], material(preyColors[i % 4], .5, .75));
  const finR = sphere('Fin', e, [size * .85, 0, -size * .2], [size * .5, size * .12, size * .35], material(preyColors[i % 4], .5, .75));
  finL.setEulerAngles(0, 0, 18); finR.setEulerAngles(0, 0, -18);
  const tail = cone('Tail', e, [0, 0, -size * 1.5], [.09, size * 1.3, .09], glowMat);
  tail.setEulerAngles(-90, 0, 0);
  app.root.addChild(e);
  prey.push({ entity: e, x: rand(-WORLD, WORLD), z: rand(-WORLD, WORLD), vx: 0, vz: 0, size, hp: 1, phase: rand(0, 6), biteCd: 0 });
}
const predators: Creature[] = [];
for (let i = 0; i < 5; i++) {
  const e = new pc.Entity('Predator');
  sphere('Body', e, [0, 0, 0], [.85, .6, 1.15], predMat);
  sphere('Jaw', e, [0, -.28, .75], [.55, .25, .55], material('#a63a4c', .4));
  sphere('Belly', e, [0, -.38, .25], [.6, .32, .85], material('#ff9d9d', .35, .85));
  sphere('Throat glow', e, [0, -.12, .95], [.34, .2, .3], material('#ff5e5e', 1.2, .8));
  for (const side of [-1, 1]) {
    sphere('Eye', e, [side * .38, .34, .78], [.15, .15, .15], material('#ffe0bd', 1.4));
    sphere('Pupil', e, [side * .38, .36, .9], [.07, .07, .07], pupilMat);
    sphere('Eye shine', e, [side * .42, .42, .9], [.05, .05, .05], material('#ffffff', 2, .9));
    const brow = cone('Brow horn', e, [side * .42, .58, .72], [.09, .34, .09], boneMat);
    brow.setEulerAngles(38, 0, side * -14);
    for (let g = 0; g < 3; g++) sphere('Gill', e, [side * .82, .08 - g * .16, .25 - g * .1], [.06, .12, .22], material('#8e2f4f', .5));
    const fin = sphere('Side fin', e, [side * .95, -.05, -.35], [.5, .1, .4], predMat);
    fin.setEulerAngles(0, 0, side * 16);
  }
  for (let t = 0; t < 5; t++) {
    const tooth = cone('Fang', e, [(t - 2) * .2, -.12, 1.05], [.07, .3, .07], boneMat);
    tooth.setEulerAngles(90, 0, 0);
  }
  for (let s = 0; s < 5; s++) {
    const spike = cone('Back spike', e, [0, .62, .5 - s * .32], [.12, .45, .12], boneMat);
    spike.setEulerAngles(-18, 0, 0);
  }
  const tail = cone('Tail', e, [0, 0, -1.5], [.2, 1.2, .2], predMat);
  tail.setEulerAngles(-90, 0, 0);
  app.root.addChild(e);
  predators.push({ entity: e, x: rand(-WORLD, WORLD), z: rand(-WORLD, WORLD), vx: 0, vz: 0, size: 1.1, hp: 34, phase: rand(0, 6), biteCd: 0 });
}
/* Dart-Beute: winzig & flink — dafür +2 DNA-Chance und flott gefressen */
for (let i = 0; i < 6; i++) {
  const size = rand(.2, .3);
  const e = new pc.Entity('Dart prey');
  sphere('Body', e, [0, 0, 0], [size, size * .8, size * 1.5], material('#a5f3fc', 1, .95));
  sphere('Eye', e, [size * .3, size * .35, size * 1.1], [.05, .05, .05], eyeMat);
  const tail = cone('Tail', e, [0, 0, -size * 1.9], [.06, size * 1.6, .06], glowMat);
  tail.setEulerAngles(-90, 0, 0);
  app.root.addChild(e);
  prey.push({ entity: e, x: rand(-WORLD, WORLD), z: rand(-WORLD, WORLD), vx: 0, vz: 0, size, hp: 1, phase: rand(0, 6), biteCd: 0, dart: true });
}
const creatureShadows: { shadow: pc.Entity; c: Creature }[] = [];
for (const c of [...prey, ...predators]) creatureShadows.push({ shadow: blobShadow(c.size * 1.5), c });
const ambient: Creature[] = [];
for (let i = 0; i < 9; i++) {
  const e = new pc.Entity('Ambient cell');
  const size = rand(.4, .8);
  sphere('Body', e, [0, 0, 0], [size, size * .85, size], material(preyColors[(i + 2) % 4], .35, .8));
  app.root.addChild(e);
  ambient.push({ entity: e, x: rand(-WORLD, WORLD), z: rand(-WORLD, WORLD), vx: 0, vz: 0, size, hp: 1, phase: rand(0, 6), biteCd: 0 });
}

/* Tiefen-Gigant: seltener Riesenräuber, fette Belohnung */
{
  const e = new pc.Entity('Deep giant');
  sphere('Body', e, [0, 0, 0], [1.9, 1.35, 2.6], material('#8e2f4f', .5));
  sphere('Jaw', e, [0, -.6, 1.7], [1.25, .55, 1.2], material('#6e213c', .4));
  sphere('Belly', e, [0, -.85, .5], [1.35, .7, 1.9], material('#ff8fab', .3, .9));
  sphere('Throat glow', e, [0, -.25, 2.1], [.75, .45, .65], material('#ff2e63', 1.6, .85));
  for (const side of [-1, 1]) {
    sphere('Eye', e, [side * .85, .75, 1.8], [.32, .32, .32], material('#ffe0bd', 1.6));
    sphere('Pupil', e, [side * .85, .78, 2.05], [.15, .15, .15], pupilMat);
    sphere('Eye shine', e, [side * .92, .88, 2.08], [.09, .09, .09], material('#ffffff', 2.2, .9));
    const horn = cone('Horn', e, [side * .9, 1.3, 1.55], [.18, .8, .18], boneMat);
    horn.setEulerAngles(42, 0, side * -18);
    for (let g = 0; g < 3; g++) sphere('Gill', e, [side * 1.85, .2 - g * .35, .5 - g * .22], [.12, .26, .5], material('#5e1f38', .5));
  }
  for (let t = 0; t < 7; t++) { const tooth = cone('Fang', e, [(t - 3) * .42, -.25, 2.35], [.15, .65, .15], boneMat); tooth.setEulerAngles(90, 0, 0); }
  for (let i = 0; i < 6; i++) { const spike = cone('Back spike', e, [0, 1.35, 1.1 - i * .7], [.26, 1, .26], boneMat); spike.setEulerAngles(-18, 0, 0); }
  const tail = cone('Tail', e, [0, 0, -3.4], [.45, 2.6, .45], material('#8e2f4f', .5));
  tail.setEulerAngles(-90, 0, 0);
  app.root.addChild(e);
  predators.push({ entity: e, x: 24, z: -24, vx: 0, vz: 0, size: 2.4, hp: 130, phase: 1, biteCd: 0, giant: true });
  creatureShadows.push({ shadow: blobShadow(3.6), c: predators[predators.length - 1] });
}
/* Goldene Nährstoffkugel: selten, kurz da, +2 DNA */
const goldFood = new pc.Entity('Golden nutrient');
sphere('Gold core', goldFood, [0, 0, 0], [.42, .42, .42], material('#ffd94d', 2.6));
const goldRing = prim('torus', 'Gold ring', goldFood, [0, 0, 0], [.75, .75, .75], material('#fff3b0', 2));
goldRing.setEulerAngles(90, 0, 0);
app.root.addChild(goldFood);
goldFood.enabled = false;
let goldActive = false, goldX = 0, goldZ = 0, goldTimer = 18, goldLife = 0;
/* Strömungen: schieben dich (und Futter) in eine Richtung */
interface Current { x: number; z: number; r: number; dx: number; dz: number; ring: pc.Entity }
const currents: Current[] = [];
for (let i = 0; i < 3; i++) {
  const a = rand(0, Math.PI * 2), x = rand(-20, 20), z = rand(-20, 20);
  const ring = prim('torus', 'Current ring', app.root, [x, -4.4, z], [5.5, 5.5, 5.5], material('#4dd8ff', 1, .3));
  ring.setEulerAngles(90, 0, 0);
  for (let k = 0; k < 3; k++) {
    const arrow = cone('Current arrow', app.root, [x + Math.cos(a) * (k - 1) * 2.4, -4.2, z + Math.sin(a) * (k - 1) * 2.4], [.4, 1.4, .4], material('#4dd8ff', 1.4, .55));
    const q = new pc.Quat().setFromAxisAngle(new pc.Vec3(Math.sin(a), 0, -Math.cos(a)), 90);
    arrow.setLocalRotation(q);
  }
  currents.push({ x, z, r: 6.5, dx: Math.cos(a), dz: Math.sin(a), ring });
}
let currentHintShown = false;

/* ---------- Partikel & Sound ---------- */
const particles: Particle[] = [];
for (let i = 0; i < 130; i++) {
  const e = sphere('Particle', app.root, [0, -50, 0], [.09, .09, .09], glowMat);
  e.enabled = false;
  particles.push({ entity: e, vx: 0, vy: 0, vz: 0, life: 0 });
}
function burst(x: number, z: number, count: number, speed = 2.4): void {
  let done = 0;
  for (const j of jellies) {
    const bob = Math.sin(elapsed * 1.1 + j.phase);
    j.entity.setPosition(j.x + Math.sin(elapsed * .14 + j.phase) * 3, .6 + bob * .55, j.z + Math.cos(elapsed * .11 + j.phase) * 3);
    const squash = 1 + bob * .13;
    j.entity.setLocalScale(squash, 2 - squash, squash);
    j.tentacles.forEach((t, i) => t.setEulerAngles(Math.sin(elapsed * 2 + j.phase + i) * 13, 0, Math.cos(elapsed * 1.7 + i) * 13));
  }
  fishSchool.forEach((f, i) => {
    const a = elapsed * .22 + i * .24;
    const r = 15 + Math.sin(i * 2.7) * 3.5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    f.setPosition(x, 1.6 + Math.sin(elapsed * 2.4 + i) * .35, z);
    f.setEulerAngles(0, Math.atan2(-Math.sin(a), Math.cos(a)) * 180 / Math.PI + 90, Math.sin(elapsed * 6 + i) * 16);
  });
  for (const p of particles) {
    if (p.life > 0) continue;
    const a = rand(0, Math.PI * 2);
    p.entity.enabled = true;
    p.entity.setPosition(x, -1.3, z);
    p.vx = Math.cos(a) * rand(.4, speed); p.vz = Math.sin(a) * rand(.4, speed); p.vy = rand(.8, 2.6);
    p.life = rand(.5, 1.15);
    const s = rand(.06, .16);
    p.entity.setLocalScale(s, s, s);
    if (++done >= count) break;
  }
}
let audio: AudioContext | null = null;
function tone(freq: number, dur = .12, type: OscillatorType = 'sine', gain = .05): void {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

/* ---------- HUD ---------- */
function say(message: string): void {
  const n = $('notice');
  n.textContent = message;
  n.classList.add('show');
  noticeTimer = 2.6;
}
function objectiveText(): string {
  if (mateActive) return '💞 Dein Partner ist da — schwimm zu ihm!';
  if (growth >= 100) return '💞 Ausgewachsen! Rufe oben deinen Partner.';
  if (health < 35) return '⚠ Gesundheit niedrig — friss und weiche Räubern aus!';
  if (energy < 20) return '⚠ Energie fast leer — friss etwas!';
  if (dna >= 2) return 'Friss weiter — oder mutiere mit 🧬 DNA (Taste E).';
  return diet === 'herbivore' ? 'Friss grüne Pflanzen und wachse.' : diet === 'carnivore' ? 'Friss Fleisch & kleine Zellen und wachse.' : 'Friss Pflanzen, Fleisch & kleine Zellen.';
}
function updateHud(): void {
  $('health').textContent = String(Math.ceil(health));
  $('health-bar').style.width = clamp(health, 0, 100) + '%';
  $('energy').textContent = String(Math.ceil(energy));
  $('energy-bar').style.width = clamp(energy, 0, 100) + '%';
  $('growth').textContent = Math.floor(growth) + '%';
  $('growth-bar').style.width = clamp(growth, 0, 100) + '%';
  $('dna').textContent = String(dna);
  $('dna-panel').textContent = String(dna);
  $('generation').textContent = String(generation);
  $('population').textContent = String(population);
  $('stage').textContent = stageName();
  $('diet').textContent = dietName();
  $('zone').textContent = zoneName();
  const mins = Math.floor(stats.playSec / 60), secs = Math.floor(stats.playSec % 60);
  $('stats').innerHTML = '🍽 Gefressen: <b>' + stats.eaten + '</b> · 🦷 Beute: <b>' + stats.preyEaten + '</b> · 🏆 Räuber besiegt: <b>' + stats.kills + '</b><br>💀 Tode: <b>' + stats.deaths + '</b> · 🧬 Mutationen: <b>' + stats.mutations + '</b> · 🔥 Beste Combo: <b>×' + stats.bestCombo + '</b><br>⏱ Spielzeit: <b>' + mins + ':' + String(secs).padStart(2, '0') + '</b> · 🎯 Meilensteine: <b>' + milestonesDone.size + '</b>';
  $('objective').textContent = objectiveText();
  document.querySelector('.meter.health')!.classList.toggle('low', health < 30);
  document.querySelector('.meter.energy')!.classList.toggle('low', energy < 20);
  const mateBtn = $<HTMLButtonElement>('mate');
  mateBtn.disabled = growth < 100 || mateActive;
  mateBtn.textContent = mateActive ? '💞 PARTNER DA!' : growth >= 100 ? '💞 PARTNER RUFEN' : '💞 PARTNER ' + Math.floor(growth) + '%';
  document.querySelectorAll('.timeline span').forEach((s, i) => s.classList.toggle('on', i <= clamp(generation - 1, 0, 4)));
  (Object.keys(upgrades) as UpgradeKey[]).forEach(k => {
    $(k + '-level').textContent = '●'.repeat(upgrades[k]) + '○'.repeat(3 - upgrades[k]) + ' ' + upgrades[k] + '/3';
    $(k + '-cost').textContent = upgrades[k] >= 3 ? 'MAX' : (upgrades[k] + 1) + ' DNA';
    document.querySelector<HTMLButtonElement>('[data-mutation="' + k + '"]')!.disabled = upgrades[k] >= 3 || dna < upgrades[k] + 1;
  });
}

/* ---------- Speichern ---------- */
const SAVE_KEY = 'superevolutiongame-v2';
function save(): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ diet, dna, generation, population, growth, upgrades, stats, milestones: [...milestonesDone] }));
  } catch { /* Speichern optional */ }
}
function load(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw) as { diet: Diet; dna: number; generation: number; population: number; growth: number; upgrades: Record<UpgradeKey, number> };
    diet = s.diet; dna = s.dna; generation = s.generation; population = s.population; growth = clamp(s.growth, 0, 100);
    (Object.keys(upgrades) as UpgradeKey[]).forEach(k => { upgrades[k] = clamp(s.upgrades[k] ?? 0, 0, 3); });
    const extra = s as { stats?: Partial<Stats>; milestones?: string[] };
    if (extra.stats) { stats.eaten = extra.stats.eaten ?? 0; stats.preyEaten = extra.stats.preyEaten ?? 0; stats.kills = extra.stats.kills ?? 0; stats.deaths = extra.stats.deaths ?? 0; stats.mutations = extra.stats.mutations ?? 0; stats.bestCombo = extra.stats.bestCombo ?? 0; stats.playSec = extra.stats.playSec ?? 0; }
    if (extra.milestones) extra.milestones.forEach(m => milestonesDone.add(m));
    return true;
  } catch { return false; }
}

/* ---------- Fressen, Wachstum, Schaden ---------- */
function milestone(id: string, text: string, reward = 2): void {
  if (milestonesDone.has(id)) return;
  milestonesDone.add(id);
  dna += reward;
  say('🎯 Meilenstein: ' + text + ' · +' + reward + ' DNA!');
  tone(880, .18, 'triangle', .06); setTimeout(() => tone(1174, .22, 'triangle', .06), 150);
  save(); updateHud();
}
function gainGrowth(base: number, kind: FoodKind | 'prey'): void {
  base *= 1 + Math.min(combo, 10) * .1;
  let mult = 1;
  if (diet === 'herbivore') mult = kind === 'plant' ? 2 : .45;
  if (diet === 'carnivore') mult = kind === 'plant' ? .45 : 2;
  if (kind === 'plant' || kind === 'algae') mult *= 1 + upgrades.filter * .35;
  const before = growth;
  growth = clamp(growth + base * mult, 0, 100);
  if (before < 100 && growth >= 100) { say('🎉 Ausgewachsen! Rufe oben deinen Partner 💞'); tone(660, .2); setTimeout(() => tone(880, .25), 140); }
}
function maybeDna(chance: number): void {
  if (Math.random() < chance) { dna++; say('🧬 DNA-Fragment gefunden · +1 DNA (jetzt ' + dna + ')'); tone(990, .15, 'triangle'); }
}
function bumpCombo(): void {
  combo++; comboTimer = 4;
  if (combo > stats.bestCombo) stats.bestCombo = combo;
  $('combo').classList.toggle('hidden', combo < 3);
  $('combo-n').textContent = String(combo);
}
function eatFood(f: Food): void {
  stats.eaten++;
  bumpCombo();
  burst(f.x, f.z, 7, 1.8);
  energy = clamp(energy + (f.kind === 'plant' ? 10 : 14), 0, 100);
  health = clamp(health + 2, 0, 100);
  gainGrowth(f.kind === 'plant' ? 4.5 : f.kind === 'algae' ? 7 : 5.5, f.kind === 'algae' ? 'plant' : f.kind);
  maybeDna(.16);
  tone(f.kind === 'plant' ? 520 : 380, .09, 'triangle', .035);
  spawnFood(f);
  updateHud();
}
function eatPrey(p: Creature): void {
  stats.preyEaten++;
  if (p.dart) { dna++; say('💨 Dart-Beute erwischt! +1 DNA extra'); }
  bumpCombo();
  burst(p.x, p.z, 14, 2.6);
  energy = clamp(energy + 18, 0, 100);
  health = clamp(health + 5, 0, 100);
  gainGrowth(9, 'prey');
  maybeDna(.55);
  say('🦷 Beute gefressen! +' + 'Wachstum');
  tone(300, .14, 'sawtooth', .04);
  p.x = rand(-WORLD, WORLD); p.z = rand(-WORLD, WORLD);
  if (Math.hypot(p.x - px, p.z - pz) < 10) p.x = clamp(px + (p.x > px ? 16 : -16), -WORLD, WORLD);
  updateHud();
}
function hurtPlayer(amount: number, fromX: number, fromZ: number): void {
  if (invuln > 0) return;
  const dmg = Math.max(1, amount - upgrades.shell * 3);
  health = clamp(health - dmg, 0, 100);
  invuln = .9; hurtFlash = .35; shake = .45;
  const d = Math.hypot(px - fromX, pz - fromZ) || 1;
  vx += (px - fromX) / d * 5; vz += (pz - fromZ) / d * 5;
  burst(px, pz, 10, 2.2);
  say('🩸 Räuberbiss! −' + Math.round(dmg) + ' Gesundheit');
  tone(140, .22, 'sawtooth', .06);
  if (health <= 0) {
    say('💀 Deine Zelle ist gestorben … ein Nachkomme schwimmt weiter. Wachstum halbiert.');
    stats.deaths++; health = 70; energy = 70; growth *= .5; px = 0; pz = 0; vx = 0; vz = 0;
    predators.forEach(p => { p.x = clamp(p.x + (p.x > 0 ? 14 : -14), -WORLD, WORLD); });
  }
  updateHud();
}
const weaponPower = () => upgrades.jaw * 5 + upgrades.claw * 6 + upgrades.spike * 4;
function ramPredator(pred: Creature, speedNow: number): void {
  if (ramCd > 0) return;
  ramCd = .65;
  const dmg = Math.round(4 + speedNow * 1.3 + weaponPower());
  pred.hp -= dmg;
  if (upgrades.toxin > 0) pred.poison = (pred.poison ?? 0) + upgrades.toxin * 2.2;
  const d = Math.hypot(pred.x - px, pred.z - pz) || 1;
  pred.vx += (pred.x - px) / d * (5 + upgrades.claw * 1.5);
  pred.vz += (pred.z - pz) / d * (5 + upgrades.claw * 1.5);
  vx *= .35; vz *= .35;
  invuln = Math.max(invuln, .55);
  burst(pred.x, pred.z, 14, 3);
  tone(180, .14, 'sawtooth', .05);
  if (pred.hp <= 0) {
    const reward = pred.giant ? 8 : 3;
    say(pred.giant ? '🏆 TIEFEN-GIGANT BESIEGT! +' + reward + ' DNA!' : '🏆 Räuber gerammt & besiegt! +' + reward + ' DNA!');
    stats.kills++; dna += reward; gainGrowth(pred.giant ? 25 : 12, 'meat'); energy = clamp(energy + 25, 0, 100);
    for (let i = 0; i < 4; i++) { const f = foods[28 + i]; f.x = clamp(pred.x + rand(-2.5, 2.5), -WORLD, WORLD); f.z = clamp(pred.z + rand(-2.5, 2.5), -WORLD, WORLD); }
    pred.hp = pred.giant ? 130 + generation * 25 : 34 + generation * 6;
    pred.x = rand(-WORLD, WORLD); pred.z = rand(-WORLD, WORLD);
    if (Math.hypot(pred.x - px, pred.z - pz) < 18) pred.x = clamp(px + (pred.x > px ? 24 : -24), -WORLD, WORLD);
    tone(520, .2, 'triangle', .06); setTimeout(() => tone(780, .25, 'triangle', .06), 150);
  } else {
    const icon = upgrades.claw > 0 ? '🐾' : upgrades.jaw > 0 ? '🦷' : upgrades.spike > 0 ? '🦔' : '💥';
    say(icon + ' Rammtreffer −' + dmg + '! ' + (pred.giant ? 'Gigant' : 'Räuber') + '-Gesundheit: ' + Math.ceil(pred.hp));
  }
  updateHud();
}
function nextGeneration(): void {
  generation++;
  growth = 0; health = 100; energy = 90; dna += 3;
  population += Math.floor(rand(4, 9));
  mateActive = false; mate.enabled = false;
  burst(px, pz, 34, 3.6);
  say('🎉 Generation ' + generation + ' geboren! +3 DNA — mutiere jetzt deinen Körper 🧬');
  tone(523, .18, 'triangle', .06);
  setTimeout(() => tone(659, .18, 'triangle', .06), 150);
  setTimeout(() => tone(784, .3, 'triangle', .06), 300);
  $('mutations').classList.remove('hidden');
  save();
  updateHud();
}

/* ---------- Eingaben ---------- */
const keys: Record<string, boolean> = {};
/* Instinkt-Steuerung: irgendwo drücken & halten — Zelle schwimmt zum Finger.
   Weiter weg vom Bildschirmzentrum = schneller, ganz außen = Schub. */
let pointerId: number | null = null, pointerX = 0, pointerY = 0, stickOriginX = 0, stickOriginY = 0;
const stickBase = $('stick-base'), stickKnob = $('stick-knob');
function drawStick(): void {
  if (pointerId === null) { stickBase.classList.add('hidden'); return; }
  stickBase.classList.remove('hidden');
  stickBase.style.left = stickOriginX + 'px';
  stickBase.style.top = stickOriginY + 'px';
  let dx = pointerX - stickOriginX, dy = pointerY - stickOriginY;
  const d = Math.hypot(dx, dy), max = 46;
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  stickKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.key.toLowerCase() === 'e') $('mutations').classList.toggle('hidden');
  if (e.key.toLowerCase() === 'p' || e.key === 'Escape') togglePause();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; pointerId = null; drawStick(); });
canvas.addEventListener('pointerdown', e => { pointerId = e.pointerId; stickOriginX = e.clientX; stickOriginY = e.clientY; pointerX = e.clientX; pointerY = e.clientY; drawStick(); });
window.addEventListener('pointermove', e => { if (pointerId === e.pointerId) { pointerX = e.clientX; pointerY = e.clientY; drawStick(); } });
const endPointer = (e: PointerEvent) => { if (pointerId === e.pointerId) { pointerId = null; drawStick(); } };
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);

function togglePause(): void {
  if (!started) return;
  paused = !paused;
  $('pause').textContent = paused ? '▶' : 'Ⅱ';
  if (paused) say('⏸ Pause');
}
$('pause').addEventListener('click', togglePause);
$('evolve').addEventListener('click', () => $('mutations').classList.toggle('hidden'));
$('close-mutations').addEventListener('click', () => $('mutations').classList.add('hidden'));
$('mate').addEventListener('click', () => {
  if (growth < 100 || mateActive) return;
  const a = rand(0, Math.PI * 2);
  mateX = clamp(px + Math.cos(a) * 20, -WORLD, WORLD);
  mateZ = clamp(pz + Math.sin(a) * 20, -WORLD, WORLD);
  mate.enabled = true;
  mateActive = true;
  say('💞 Partner gerufen! Folge dem rosa Punkt auf dem Radar.');
  tone(880, .2, 'sine', .05); setTimeout(() => tone(1174, .25, 'sine', .05), 160);
  updateHud();
});
document.querySelectorAll<HTMLButtonElement>('.mutation').forEach(button => {
  button.addEventListener('click', () => {
    const k = button.dataset.mutation as UpgradeKey;
    const cost = upgrades[k] + 1;
    if (upgrades[k] >= 3 || dna < cost) return;
    dna -= cost;
    upgrades[k]++; stats.mutations++;
    refreshParts();
    burst(px, pz, 18, 2.8);
    const names: Record<UpgradeKey, string> = {
      speed: '⚡ Geißel gewachsen — du schwimmst schneller!',
      jaw: '🦷 Kiefer gewachsen — Rammen beißt jetzt zu!',
      claw: '🐾 Krallen gewachsen — Rammen reißt Wunden!',
      spike: '🦔 Stacheln gewachsen — Räuber verletzen sich!',
      shell: '⬡ Schutzmembran dicker — weniger Schaden!',
      sense: '👁 Augen gewachsen — Futter wird angezogen!',
      filter: '🌀 Filtermund gewachsen — Pflanzen nähren mehr!',
      toxin: '☠ Giftdrüsen gewachsen — Rammen vergiftet Räuber!',
      jet: '🪁 Düsenflossen gewachsen — Schub wird stärker & sparsamer!',
      regen: '✚ Regenerationskern gewachsen — du heilst schneller!',
    };
    say(names[k]);
    tone(740, .16, 'triangle', .05);
    save();
    updateHud();
  });
});
$('reset').addEventListener('click', () => {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* egal */ }
  location.reload();
});
document.querySelectorAll<HTMLButtonElement>('[data-diet]').forEach(button => {
  button.addEventListener('click', () => {
    diet = button.dataset.diet as Diet;
    $('start').style.display = 'none';
    started = true;
    audio = new AudioContext();
    say(dietName() + ' — friss dich groß! 🦠');
    save();
    updateHud();
  });
});

/* ---------- Radar ---------- */
const radar = $<HTMLCanvasElement>('radar');
const rctx = radar.getContext('2d')!;
function drawRadar(): void {
  const c = 56, scale = 52 / WORLD;
  rctx.clearRect(0, 0, 112, 112);
  rctx.strokeStyle = 'rgba(112,221,214,.25)';
  for (const r of [18, 36, 52]) { rctx.beginPath(); rctx.arc(c, c, r, 0, Math.PI * 2); rctx.stroke(); }
  const sweep = elapsed * 1.4 % (Math.PI * 2);
  rctx.strokeStyle = 'rgba(95,242,210,.5)';
  rctx.beginPath(); rctx.moveTo(c, c); rctx.lineTo(c + Math.cos(sweep) * 52, c + Math.sin(sweep) * 52); rctx.stroke();
  rctx.save();
  rctx.beginPath(); rctx.arc(c, c, 53, 0, Math.PI * 2); rctx.clip();
  const dot = (x: number, z: number, color: string, r: number) => {
    rctx.fillStyle = color;
    rctx.beginPath();
    rctx.arc(c + (x - px) * scale, c + (z - pz) * scale, r, 0, Math.PI * 2);
    rctx.fill();
  };
  for (const f of foods) if (Math.hypot(f.x - px, f.z - pz) < WORLD) dot(f.x, f.z, f.kind === 'plant' ? 'rgba(164,255,121,.75)' : 'rgba(255,122,107,.85)', 2);
  for (const p of prey) dot(p.x, p.z, '#ffd97a', 2.6);
  for (const p of predators) dot(p.x, p.z, p.giant ? '#ff2e88' : '#ff4d6d', p.giant ? 5.5 : 3.6);
  if (goldActive) dot(goldX, goldZ, '#ffd94d', 4.5);
  if (mateActive) dot(mateX, mateZ, '#ff9ed2', 4.4);
  dot(px, pz, '#ffffff', 3.4);
  rctx.restore();
}

/* ---------- Haupt-Loop ---------- */
let camX = 0, camZ = 0;
app.on('update', (dt: number) => {
  const step = Math.min(dt, .04);
  elapsed += step;
  /* Umgebung lebt auch im Startbildschirm */
  kelps.forEach(k => k.e.setEulerAngles(0, 0, Math.sin(elapsed * .8 + k.phase) * 7));
  bubbles.forEach((b, i) => {
    const p = b.getPosition();
    b.setPosition(p.x + Math.sin(elapsed + i) * step * .3, p.y + step * .55, p.z);
    if (p.y > 9) b.setPosition(rand(-36, 36), -5, rand(-36, 36));
  });
  if ((elapsed * 60 | 0) % 2 === 0) plankton.forEach((p, i) => {
    const pos = p.getPosition();
    p.setPosition(pos.x + Math.sin(elapsed * .4 + i) * step * .5, pos.y + Math.cos(elapsed * .3 + i) * step * .24, pos.z);
  });
  for (const p of particles) {
    if (p.life <= 0) continue;
    p.life -= step;
    const pos = p.entity.getPosition();
    /* Leichter Auftrieb + Wasserwiderstand — Funken steigen wie Bläschen auf */
    p.vy += step * 1.4;
    p.vx *= (1 - step * 1.1); p.vz *= (1 - step * 1.1); p.vy *= (1 - step * .7);
    p.entity.setPosition(pos.x + p.vx * step, pos.y + p.vy * step, pos.z + p.vz * step);
    if (p.life <= 0) p.entity.enabled = false;
  }
  if (!started || paused) {
    camera.setPosition(Math.sin(elapsed * .12) * 6, 11, 18);
    camera.lookAt(0, -1.5, 0);
    player.setPosition(0, -1.3 + Math.sin(elapsed * 2) * .15, 0);
    player.setEulerAngles(0, elapsed * 24, 0);
    return;
  }

  ramCd = Math.max(0, ramCd - step);
  if (comboTimer > 0) { comboTimer -= step; if (comboTimer <= 0) { combo = 0; $('combo').classList.add('hidden'); } }
  invuln = Math.max(0, invuln - step);
  hurtFlash = Math.max(0, hurtFlash - step);
  shake = Math.max(0, shake - step * 1.6);
  playerMat.emissiveIntensity = hurtFlash > 0 ? 2.2 : .4;

  /* Unsichtbarer Analogstick: Druckpunkt = Mitte, Ziehen = Richtung + Tempo,
     weit ziehen (über den Stick-Rand hinaus) = Schub. WASD geht auch. */
  let ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  let iz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
  let pointerBoost = false;
  if (pointerId !== null) {
    const dx = pointerX - stickOriginX, dy = pointerY - stickOriginY;
    const dist = Math.hypot(dx, dy), radius = 72;
    if (dist < 9) { ix = 0; iz = 0; }
    else {
      const mag = Math.min(dist / radius, 1);
      ix = dx / dist * mag;
      iz = dy / dist * mag;
      pointerBoost = dist > radius * 1.45;
    }
  }
  const inputMag = Math.hypot(ix, iz);
  const moving = inputMag > .1;
  const boosting = (keys.shift || keys[' '] || pointerBoost) && energy > 2 && moving;
  const jetBoost = 1 + upgrades.jet * .35;
  const speed = (5 + upgrades.speed * 1.25) * (boosting ? 1.8 * jetBoost : .45 + inputMag * .55) * (energy <= 0 ? .55 : 1);
  vx += (ix * speed - vx) * Math.min(1, step * 4.2);
  vz += (iz * speed - vz) * Math.min(1, step * 4.2);
  for (const c of currents) {
    c.ring.setEulerAngles(90, 0, elapsed * 24);
    if (Math.hypot(px - c.x, pz - c.z) < c.r) {
      vx += c.dx * step * 7; vz += c.dz * step * 7;
      if (!currentHintShown) { currentHintShown = true; say('🌊 Strömung! Sie schiebt dich — nutze sie für Tempo & Rammangriffe.'); }
    }
  }
  px = clamp(px + vx * step, -WORLD, WORLD);
  pz = clamp(pz + vz * step, -WORLD, WORLD);
  const speedNow = Math.hypot(vx, vz);
  if (speedNow > .4) {
    const targetYaw = Math.atan2(vx, vz);
    let diff = targetYaw - yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    yaw += diff * Math.min(1, step * 7);
  }
  const size = playerSize();
  const pulse = 1 + Math.sin(elapsed * 4.5) * .025;
  player.setPosition(px, -1.3 + Math.sin(elapsed * 2.2) * .13, pz);
  player.setEulerAngles(Math.sin(elapsed * 3) * 3, yaw * 180 / Math.PI, clamp(-vx * .8, -9, 9));
  player.setLocalScale(size * pulse, size * pulse, size * pulse);
  const squash = 1 + clamp(Math.hypot(vx, vz) / 60, 0, .14);
  membrane.setLocalScale(.82 / squash, .74 / squash, .82 * squash);
  /* SuperSpore-Leben: Kern pulsiert, Organellen kreisen, Aura atmet */
  const corePulse = 1 + Math.sin(elapsed * 3.4) * .14;
  nucleusMesh.setLocalScale(.36 * corePulse, .36 * corePulse, .36 * corePulse);
  nucleusCore.setLocalScale(.16 * (1 + Math.sin(elapsed * 5.2) * .2), .16 * (1 + Math.sin(elapsed * 5.2) * .2), .16 * (1 + Math.sin(elapsed * 5.2) * .2));
  organelles.forEach((o, i) => {
    const a = i / organelles.length * Math.PI * 2 + elapsed * .9;
    o.setLocalPosition(Math.cos(a) * .48, Math.sin(i * 2.1 + elapsed * 1.3) * .3, Math.sin(a) * .48);
  });
  const auraPulse = 1 + Math.sin(elapsed * 2.6) * .05;
  aura.setLocalScale(.98 * auraPulse, .9 * auraPulse, .98 * auraPulse);
  rimShell.setLocalScale(.9 * (1 + Math.sin(elapsed * 2.1 + 1) * .03), .82 * (1 + Math.sin(elapsed * 2.1 + 1) * .03), .9 * (1 + Math.sin(elapsed * 2.1 + 1) * .03));
  cellBubbles.forEach((b, i) => {
    const p = b.getLocalPosition();
    b.setLocalPosition(p.x, p.y + Math.sin(elapsed * 2 + i * 1.7) * .0015, p.z);
  });
  /* Wasseroberfläche sanft bewegen */
  waterSurface.setPosition(Math.sin(elapsed * .07) * 1.2, 17 + Math.sin(elapsed * .35) * .18, Math.cos(elapsed * .06) * 1.2);
  surfaceGlow.setPosition(Math.sin(elapsed * .09) * 2, 16.2 + Math.sin(elapsed * .4) * .15, Math.cos(elapsed * .08) * 2);
  cilia.forEach((c, i) => {
    if (!c.enabled) return;
    const a = i / 20 * Math.PI * 2 + elapsed * (moving ? 2.4 : .7);
    const r = .8 + Math.sin(elapsed * 5 + i * 1.7) * .07;
    c.setLocalPosition(Math.cos(a) * r, Math.sin(elapsed * 5 + i) * .14, Math.sin(a) * r);
  });
  if (boosting && Math.random() < .55) burst(px - Math.sin(yaw), pz - Math.cos(yaw), 1, .7);
  playerGlow.setPosition(px, .6, pz);
  playerShadow.setPosition(px, -4.88, pz);
  playerShadow.setLocalScale(1.15 * size, .06, 1.15 * size);
  for (const s of creatureShadows) s.shadow.setPosition(s.c.x, -4.88, s.c.z);
  camera.camera!.fov += ((boosting ? 55 : 48) - camera.camera!.fov) * Math.min(1, step * 3.5);

  /* Energie / Gesundheit — Regenerationskern heilt & lädt schneller */
  stats.playSec += step;
  const boostCost = 10 - upgrades.jet * 2;
  energy = clamp(energy + step * (boosting ? -boostCost : moving ? -1.1 : 1.6 + upgrades.regen * .9), 0, 100);
  if (energy <= 0) health = clamp(health - step * 2.2, 0, 100);
  else if (energy > 45 && invuln <= 0) health = clamp(health + step * (.9 + upgrades.regen * .8), 0, 100);
  /* Regenerations-Ring pulsieren */
  if (regenCore.enabled) {
    const rp = 1 + Math.sin(elapsed * 4) * .18;
    regenCore.setLocalScale(.2 * rp * (0.8 + upgrades.regen * .3), .2 * rp * (0.8 + upgrades.regen * .3), .2 * rp * (0.8 + upgrades.regen * .3));
    regenRing.setEulerAngles(90, elapsed * 60, 0);
  }
  /* Düsenflossen schlagen beim Schub */
  if (upgrades.jet > 0) jetFins.forEach((f, i) => f.setEulerAngles(0, (i === 0 ? -18 : 18), (i === 0 ? 12 : -12) + Math.sin(elapsed * (boosting ? 14 : 5)) * (boosting ? 22 : 8)));
  if (health <= 0) hurtPlayer(0, px + 1, pz);

  /* Tiefenzonen: Licht (nah) → Kelp (mittel) → Tiefe (fern) */
  const distC = Math.hypot(px, pz);
  const newZone = distC < 11 ? 0 : distC < 21 ? 1 : 2;
  if (newZone !== zone) {
    zone = newZone;
    if (zone === 1) { fog.density = .02; fog.color.set(.03, .17, .22); sun.light!.intensity = 2; say('🌿 Kelpzone — mehr Pflanzen, aber Räuber lauern hier.'); }
    else if (zone === 2) { fog.density = .026; fog.color.set(.015, .1, .18); sun.light!.intensity = 1.5; say('🌑 Tiefenzone — dunkel, gefährlich … aber die Beute gibt mehr!'); milestone('deep', 'Tiefenzone erreicht'); }
    else { fog.density = .017; fog.color.set(.03, .16, .25); sun.light!.intensity = 2.4; }
    if (!zoneHintShown) { zoneHintShown = true; }
    updateHud();
  }
  /* Algenblüte: alle ~90 s für 20 s viele Pflanzen */
  if (!bloomActive) {
    bloomTimer -= step;
    if (bloomTimer <= 0) {
      bloomActive = true; bloomLeft = 20;
      for (let i = 0; i < 10; i++) { const f = foods[i]; f.kind = 'algae'; f.x = clamp(px + rand(-14, 14), -WORLD, WORLD); f.z = clamp(pz + rand(-14, 14), -WORLD, WORLD); }
      say('🌸 Algenblüte! Iss die hellgrünen Algen für Extra-Wachstum!');
      tone(784, .2, 'triangle', .05); setTimeout(() => tone(1046, .25, 'triangle', .05), 160);
      milestone('bloom', 'Algenblüte erlebt');
    }
  } else {
    bloomLeft -= step;
    if (bloomLeft <= 0) {
      bloomActive = false; bloomTimer = rand(70, 110);
      foods.forEach((f, i) => { if (f.kind === 'algae') f.kind = i < 28 ? 'plant' : 'meat'; });
      say('🌸 Die Algenblüte ist vorbei …');
    }
  }

  /* Nahrung: Anziehung durch Sensoren, Fressen bei Kontakt */
  const eatReach = .95 * size + upgrades.sense * .22;
  for (const f of foods) {
    const dx = px - f.x, dz = pz - f.z, d = Math.hypot(dx, dz);
    if (upgrades.sense > 0 && d < 3 + upgrades.sense * 1.6 && d > eatReach) {
      f.x += dx / d * step * (1.4 + upgrades.sense);
      f.z += dz / d * step * (1.4 + upgrades.sense);
    }
    f.entity.setPosition(f.x, -1.55 + Math.sin(elapsed * 2 + f.phase) * .22, f.z);
    const fp = 1 + Math.sin(elapsed * 3.4 + f.phase) * .16;
    f.entity.setLocalScale(fp, fp, fp);
    f.entity.setEulerAngles(0, elapsed * 40 + f.phase * 60, 0);
    if (d < eatReach) eatFood(f);
  }

  /* Goldene Nährstoffkugel */
  if (!goldActive) {
    goldTimer -= step;
    if (goldTimer <= 0) {
      goldActive = true; goldLife = 14;
      goldX = clamp(px + rand(-18, 18), -WORLD, WORLD);
      goldZ = clamp(pz + rand(-18, 18), -WORLD, WORLD);
      goldFood.enabled = true;
      say('✨ Goldene Nährstoffkugel erschienen! Gelber Punkt auf dem Radar — schnell hin!');
      tone(1174, .2, 'triangle', .05);
    }
  } else {
    goldLife -= step;
    goldFood.setPosition(goldX, -1.3 + Math.sin(elapsed * 3.2) * .25, goldZ);
    goldFood.setEulerAngles(0, elapsed * 90, 0);
    if (Math.hypot(px - goldX, pz - goldZ) < eatReach + .4) {
      goldActive = false; goldFood.enabled = false; goldTimer = rand(24, 40);
      dna += 2; energy = clamp(energy + 30, 0, 100); health = clamp(health + 10, 0, 100);
      bumpCombo(); gainGrowth(12, 'plant');
      burst(goldX, goldZ, 26, 3.4);
      say('✨ Goldkugel gefressen! +2 DNA, viel Wachstum!');
      tone(880, .18, 'triangle', .06); setTimeout(() => tone(1318, .25, 'triangle', .06), 130);
      updateHud();
    } else if (goldLife <= 0) {
      goldActive = false; goldFood.enabled = false; goldTimer = rand(24, 40);
      say('✨ Die Goldkugel ist verblasst …');
    }
  }

  /* Beute: wandert, flieht, wird gefressen wenn du groß/Stark genug bist */
  const canEat = (p: Creature) => size + upgrades.jaw * .22 + upgrades.claw * .15 >= p.size + .18;
  for (const p of prey) {
    const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz) || 1;
    let ax = Math.sin(elapsed * .7 + p.phase) * 1.1, az = Math.cos(elapsed * .6 + p.phase) * 1.1;
    if (d < 6) { const flee = p.dart ? 5.2 : 3.4; ax += dx / d * flee; az += dz / d * flee; }
    p.vx += (ax - p.vx) * Math.min(1, step * 2.4);
    p.vz += (az - p.vz) * Math.min(1, step * 2.4);
    p.x = clamp(p.x + p.vx * step, -WORLD, WORLD);
    p.z = clamp(p.z + p.vz * step, -WORLD, WORLD);
    p.entity.setPosition(p.x, -1.45 + Math.sin(elapsed * 2.6 + p.phase) * .16, p.z);
    if (Math.hypot(p.vx, p.vz) > .2) p.entity.setEulerAngles(0, Math.atan2(p.vx, p.vz) * 180 / Math.PI, 0);
    if (d < eatReach + p.size && (canEat(p) || speedNow > 2.6 || weaponPower() > 0)) eatPrey(p);
  }
  for (const p of ambient) {
    p.x = clamp(p.x + Math.sin(elapsed * .35 + p.phase) * step * .8, -WORLD, WORLD);
    p.z = clamp(p.z + Math.cos(elapsed * .3 + p.phase) * step * .8, -WORLD, WORLD);
    p.entity.setPosition(p.x, -2.1 + Math.sin(elapsed * 1.8 + p.phase) * .25, p.z);
  }

  /* Gift: Räuber verlieren über Zeit Gesundheit */
  for (const p of predators) {
    if ((p.poison ?? 0) > 0) {
      p.poison = (p.poison ?? 0) - step * 2.2;
      p.hp -= step * 3;
      if (Math.random() < .25) burst(p.x, p.z, 1, .8);
      if (p.hp <= 0) {
        stats.kills++;
        dna += p.giant ? 8 : 3;
        say(p.giant ? '☠ TIEFEN-GIGANT vergiftet! +8 DNA!' : '☠ Räuber vergiftet! +' + (p.giant ? 8 : 3) + ' DNA!');
        gainGrowth(p.giant ? 25 : 12, 'meat'); energy = clamp(energy + 25, 0, 100);
        p.poison = 0;
        p.hp = p.giant ? 130 + generation * 25 : 34 + generation * 6;
        p.x = rand(-WORLD, WORLD); p.z = rand(-WORLD, WORLD);
        if (Math.hypot(p.x - px, p.z - pz) < 18) p.x = clamp(px + (p.x > px ? 24 : -24), -WORLD, WORLD);
        tone(520, .2, 'triangle', .06);
        updateHud();
      }
    }
  }

  /* Räuber: jagen, beißen, verletzen sich an Stacheln */
  for (const p of predators) {
    p.biteCd = Math.max(0, p.biteCd - step);
    const dx = px - p.x, dz = pz - p.z, d = Math.hypot(dx, dz) || 1;
    let ax = Math.sin(elapsed * .5 + p.phase) * 1.2, az = Math.cos(elapsed * .45 + p.phase) * 1.2;
    if (d < (p.giant ? 17 : 14)) { const chase = p.giant ? 2.1 : d < 6 ? 3.1 : 2; ax = dx / d * chase; az = dz / d * chase; }
    p.vx += (ax - p.vx) * Math.min(1, step * 1.8);
    p.vz += (az - p.vz) * Math.min(1, step * 1.8);
    p.x = clamp(p.x + p.vx * step, -WORLD, WORLD);
    p.z = clamp(p.z + p.vz * step, -WORLD, WORLD);
    p.entity.setPosition(p.x, -1.5 + Math.sin(elapsed * 2.1 + p.phase) * .17, p.z);
    if (Math.hypot(p.vx, p.vz) > .2) p.entity.setEulerAngles(0, Math.atan2(p.vx, p.vz) * 180 / Math.PI, 0);
    const touchDist = (p.giant ? 2.6 : 1.45) * size + .55;
    if (d < touchDist) {
      const toward = speedNow > .5 ? (vx * -dx + vz * -dz) / (speedNow * d) : 0;
      if (speedNow > 2.3 && toward > .25) {
        ramPredator(p, speedNow);
      } else if (p.biteCd <= 0) {
        p.biteCd = 1.15;
        if (upgrades.spike > 0) {
          p.hp -= upgrades.spike * 5;
          p.vx -= dx / d * 5; p.vz -= dz / d * 5;
          burst(p.x, p.z, 8, 2.2);
          say('🦔 Räuber hat sich an deinen Stacheln verletzt!');
          if (p.hp <= 0) { stats.kills++; dna += 2; say('🏆 Räuber an deinen Stacheln gestorben! +2 DNA'); p.hp = p.giant ? 130 + generation * 25 : 34 + generation * 6; p.x = rand(-WORLD, WORLD); p.z = rand(-WORLD, WORLD); }
        }
        hurtPlayer((p.giant ? 20 : 11) + generation, p.x, p.z);
      }
    }
  }

  /* Partner */
  if (mateActive) {
    const dx = px - mateX, dz = pz - mateZ, d = Math.hypot(dx, dz) || 1;
    mateX += dx / d * step * 3.4;
    mateZ += dz / d * step * 3.4;
    mate.setPosition(mateX, -1.3 + Math.sin(elapsed * 3) * .16, mateZ);
    mate.setEulerAngles(0, Math.atan2(dx, dz) * 180 / Math.PI, 0);
    const ms = size * .96;
    mate.setLocalScale(ms, ms, ms);
    heartTimer -= step;
    if (heartTimer <= 0) { heartTimer = .5; burst(mateX, mateZ, 2, .8); }
    if (d < 1.5 * size + .4) nextGeneration();
  }

  /* Kamera folgt, zoomt mit Wachstum heraus */
  /* Leichter Vorhalt in Fahrtrichtung — du siehst, wohin du schwimmst */
  const leadX = px + vx * .55, leadZ = pz + vz * .55;
  camX += (leadX - camX) * Math.min(1, step * 3.1);
  camZ += (leadZ - camZ) * Math.min(1, step * 3.1);
  const zoom = 1 + (size - .78) * .55;
  camera.setPosition(
    camX + (shake > 0 ? rand(-shake, shake) * .35 : 0),
    8.8 * zoom,
    camZ + 13.2 * zoom + (shake > 0 ? rand(-shake, shake) * .35 : 0),
  );
  camera.lookAt(camX, -1.6, camZ);

  hudTimer += step;
  if (hudTimer >= .15) {
    hudTimer = 0; updateHud(); drawRadar();
    if (stats.eaten >= 25) milestone('eat25', '25× gefressen');
    if (stats.eaten >= 100) milestone('eat100', '100× gefressen', 4);
    if (stats.preyEaten >= 10) milestone('prey10', '10× Beute gefressen');
    if (stats.kills >= 3) milestone('kill3', '3 Räuber besiegt', 4);
    if (stats.bestCombo >= 10) milestone('combo10', 'Combo ×10 erreicht', 3);
    if (generation >= 3) milestone('gen3', 'Generation 3 erreicht', 4);
    if (stats.playSec >= 300) milestone('play5', '5 Minuten überlebt', 3);
  }
  saveTimer += step;
  if (saveTimer >= 6) { saveTimer = 0; save(); }
  if (noticeTimer > 0) {
    noticeTimer -= step;
    if (noticeTimer <= 0) $('notice').classList.remove('show');
  }
});
app.on('resize', () => { camera.camera!.aspectRatio = canvas.clientWidth / canvas.clientHeight; });

/* ---------- Start ---------- */
const hadSave = load();
refreshParts();
if (hadSave) {
  $('start').style.display = 'none';
  started = true;
  audio = null;
  const unlockAudio = () => { if (!audio) audio = new AudioContext(); window.removeEventListener('pointerdown', unlockAudio); };
  window.addEventListener('pointerdown', unlockAudio);
  setTimeout(() => say('👋 Willkommen zurück, Generation ' + generation + '! ' + dietName()), 400);
}
updateHud();
drawRadar();
app.start();
