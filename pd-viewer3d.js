// 3D-Vorschau: Die bedruckten Original-Schnittteile werden virtuell
// zusammengenäht und fallen über eine unsichtbare Puppe (siehe sim3d.js).
// Jede Textur ist exakt das Schnittteil, das auch gedruckt wird.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { renderPiece } from './pd-render.js?v=72';
import { buildGarment, createSim } from './pd-sim3d.js?v=72';

function pieceTexture(piece, design, extra = null, maxPx = 4096) {
  const b = piece.bounds;
  const pxPerMm = Math.min(4, maxPx / Math.max(b.w, b.h));
  const c = document.createElement('canvas');
  c.width = Math.ceil(b.w * pxPerMm);
  c.height = Math.ceil(b.h * pxPerMm);
  const ctx = c.getContext('2d');
  renderPiece(ctx, piece, design, { pxPerMm, mode: 'texture' });
  if (extra) {
    ctx.save();
    ctx.setTransform(pxPerMm, 0, 0, pxPerMm, -b.minX * pxPerMm, -b.minY * pxPerMm);
    extra(ctx);
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const uvOf = (piece, x, y) => {
  const b = piece.bounds;
  return [(x - b.minX) / b.w, (y - b.minY) / b.h];
};

// Knopfleiste nur für die Ansicht auf das Vorderteil malen (nicht in die Produktionsdatei)
function placketPainter(pattern, design) {
  const depth = pattern.params.frontNeckDepth;
  return (ctx) => {
    const top = depth - 2;
    const len = 150;
    ctx.fillStyle = design.trim || design.background;
    ctx.fillRect(-16, top, 32, len);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-16, top, 32, len);
    for (let i = 0; i < 3; i++) {
      const y = top + 28 + i * 42;
      ctx.beginPath();
      ctx.arc(0, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f4f4f4';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const [dx, dy] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
        ctx.beginPath();
        ctx.arc(dx, y + dy, 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
}

// Zip-Shirt: Reissverschluss nur für die Ansicht malen (nicht in die Produktionsdatei).
// Vorderteil: vorne in der Mitte ab Halsnaht nach unten. Stehkragen: an beiden Enden (vordere Mitte) bis oben.
function zipTeeth(ctx, x, y0, y1, color, half = 7) {
  const dark = luminanceOf(color) > 0.5;
  ctx.fillStyle = color;
  ctx.fillRect(x - half, y0, 2 * half, y1 - y0);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x - half, y0);
  ctx.lineTo(x - half, y1);
  ctx.moveTo(x + half, y0);
  ctx.lineTo(x + half, y1);
  ctx.stroke();
  ctx.fillStyle = dark ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.55)';
  for (let y = y0 + 1; y < y1 - 1; y += 2.2) ctx.fillRect(x - 2.2 + ((Math.round((y - y0) / 2.2) % 2) * 1.4), y, 3, 1.2);
}
// Hälfte des Reissverschlusses an einem Ende des Stehkragens: nur die Zähnchen an der Kante
function zipEdge(ctx, x, dir, y0, y1, color) {
  const dark = luminanceOf(color) > 0.5;
  ctx.fillStyle = dark ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.55)';
  for (let y = y0 + 1, k = 0; y < y1 - 1; y += 2.2, k++) ctx.fillRect(k % 2 ? x - dir * 3 : x - dir * 1.6, y, 1.6 * dir > 0 ? 1.6 : -1.6, 1.2);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x - dir * 4, y0);
  ctx.lineTo(x - dir * 4, y1);
  ctx.stroke();
}
function luminanceOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
function zipFrontPainter(pattern, design) {
  const top = pattern.params.frontNeckDepth - 2;
  const len = pattern.params.zipLength || 140;
  const color = design.trim || design.background;
  return (ctx) => {
    zipTeeth(ctx, 0, top, top + len, color);
    // unteres Ende (Riegel)
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-8, top + len - 2, 16, 2);
    // Schieber mit Zuglasche oben
    ctx.fillStyle = '#d9d9d9';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.roundRect(-5, top + 2, 10, 12, 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-3.2, top + 12, 6.4, 20, 3);
    ctx.fill();
    ctx.stroke();
  };
}
function zipStandPainter(piece, design) {
  const w = Math.abs(piece.cut[0][0]);
  const h = piece.cut[0][1];
  const color = design.trim || design.background;
  return (ctx) => {
    zipEdge(ctx, w, 1, 8, h + 2, color);
    zipEdge(ctx, -w, -1, 8, h + 2, color);
  };
}

export function buildPoloModel(pattern, design) {
  const g = buildGarment(pattern);
  const sim = createSim(g);
  const group = new THREE.Group();
  const meshes = [];
  let collarMesh = null;

  for (const id of g.ids) {
    const ms = g.meshes[id];
    const piece = ms.piece;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(ms.uv2d.length * 3);
    const uv = new Float32Array(ms.uv2d.length * 2);
    ms.uv2d.forEach(([x, y], k) => {
      const [u, v] = uvOf(piece, x, y);
      uv[2 * k] = u;
      uv[2 * k + 1] = v;
    });
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(Array.from(ms.tris));
    const mat = new THREE.MeshStandardMaterial({
      map: pieceTexture(
        piece,
        design,
        pattern.model === 'zip'
          ? id === 'front'
            ? zipFrontPainter(pattern, design)
            : id === 'stand_out'
              ? zipStandPainter(piece, design)
              : null
          : id === 'front' && pattern.model !== 'tshirt'
            ? placketPainter(pattern, design)
            : null,
      ),
      // Kragen/Bündchen sind doppelt gelegter Stoff → beidseitig in der Stofffarbe
      side: piece.zone === 'collar' ? THREE.DoubleSide : THREE.FrontSide,
      roughness: 1,
      metalness: 0,
    });
    // Innenseite: nur weisser Stoff (das Design scheint innen nicht durch) – nur Ansicht
    const inner = new THREE.MeshStandardMaterial({ color: '#f2f2f0', side: THREE.BackSide, roughness: 1, metalness: 0 });
    // Innenseite 2 mm nach innen versetzt: an Falten und Nahtkanten deckt die Aussenseite sie zu
    // (sonst blitzt dort Weiss auf)
    inner.userData.inset = { value: -2 };
    inner.onBeforeCompile = (sh) => {
      sh.uniforms.uInset = inner.userData.inset;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uInset;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(objectNormal) * uInset;');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = id;
    if (piece.zone !== 'collar') mesh.add(new THREE.Mesh(geo, inner));
    if (id === g.collarId) collarMesh = mesh;
    group.add(mesh);
    meshes.push({ ms, geo, mat, inner: piece.zone === 'collar' ? null : inner, id });
  }

  const P = g.P;
  // Welche Dreiecksseite zeigt nach aussen? Mehrheitsentscheid: Normale gegen die Richtung von der
  // Körper- bzw. Armachse weg (Ärmel um die Armachse, alles andere um die senkrechte Körperachse).
  const M = g.m;
  const outward = (id, x, y, z) => {
    const side = id === 'sleeve_l' ? 1 : id === 'sleeve_r' ? -1 : 0;
    if (!side) return [x, 0, z];
    const jx = side * (M.spx - 45);
    const jy = M.H_sp - 50;
    const dx = side * Math.sin(M.alpha);
    const dy = -Math.cos(M.alpha);
    const t = Math.max(0, (x - jx) * dx + (y - jy) * dy);
    return [x - (jx + dx * t), y - (jy + dy * t), z];
  };
  const orient = ({ geo, mat, inner, id }) => {
    if (!inner) return;
    const p = geo.attributes.position.array;
    const nn = geo.attributes.normal.array;
    let s = 0;
    for (let i = 0; i < p.length; i += 3) {
      const [ox, oy, oz] = outward(id, p[i], p[i + 1], p[i + 2]);
      s += Math.sign(nn[i] * ox + nn[i + 1] * oy + nn[i + 2] * oz);
    }
    const out = s >= 0 ? THREE.FrontSide : THREE.BackSide;
    if (mat.side !== out) {
      mat.side = out;
      inner.side = out === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide;
      // nach innen = gegen die Aussen-Normale
      inner.userData.inset.value = out === THREE.FrontSide ? -2 : 2;
      mat.needsUpdate = inner.needsUpdate = true;
    }
  };
  const update = () => {
    for (const e of meshes) {
      const { ms, geo } = e;
      const pos = geo.attributes.position.array;
      pos.set(P.subarray(ms.offset * 3, (ms.offset + ms.uv2d.length) * 3));
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      orient(e);
    }
    collarMesh.visible = sim.collarOn;
  };
  update();

  group.scale.setScalar(0.001);
  group.position.y = -g.m.H_hps * 0.0005;
  return { group, sim, update };
}

// Weicher Bodenschatten unter dem Shirt (dreht sich mit, wie ein Schatten auf dem Boden)
function floorShadow(scene, group) {
  const box = new THREE.Box3().setFromObject(group);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(25,8,50,0.62)');
  g.addColorStop(0.45, 'rgba(25,8,50,0.32)');
  g.addColorStop(1, 'rgba(25,8,50,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.scale.set((box.max.x - box.min.x) * 1.15, (box.max.z - box.min.z) * 2.4 + 0.25, 1);
  m.rotation.x = -Math.PI / 2;
  m.position.set((box.min.x + box.max.x) / 2, box.min.y - 0.045, (box.min.z + box.max.z) / 2);
  m.renderOrder = -1;
  m.name = 'bodenschatten';
  scene.add(m);
  return m;
}

export function openViewer(container, pattern, design) {
  // Durchsichtiger Hintergrund: dahinter liegt die farbige, bewegte Bühne aus dem CSS (.viewerWrap)
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = null;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  camera.position.set(0, 0.05, 2.3);
  // Weiches Licht von allen Seiten: Form sichtbar, aber keine dunklen Schatten
  scene.add(new THREE.HemisphereLight('#ffffff', '#e4e6ea', 2.4));
  const key = new THREE.DirectionalLight('#ffffff', 0.55);
  key.position.set(1.2, 2, 2.5);
  scene.add(key);
  const fillL = new THREE.DirectionalLight('#ffffff', 0.35);
  fillL.position.set(-2, 0.5, 1.5);
  scene.add(fillL);
  const rim = new THREE.DirectionalLight('#ffffff', 0.45);
  rim.position.set(-1.5, 1.5, -2.5);
  scene.add(rim);

  const model = buildPoloModel(pattern, design);
  scene.add(model.group);
  model.group.visible = false; // erst zeigen, wenn fertig geglättet
  let sewing = true;
  let shadow = null;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.02, 0);
  controls.minDistance = 0.6;
  controls.maxDistance = 4;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.4;
  renderer.domElement.addEventListener('pointerdown', () => (controls.autoRotate = false));

  // Handy und Tablet: Das Shirt füllt die Ansicht so gross wie möglich und steht genau in der Mitte.
  // Dreht oder zoomt der Kunde selbst, bleibt seine Ansicht stehen.
  const mobil = !window.matchMedia('(min-width: 1000px)').matches;
  let box = null;
  let selbst = false;
  if (mobil) {
    renderer.domElement.style.touchAction = 'pan-y'; // senkrecht wischen scrollt die Seite, seitlich dreht das Shirt
    controls.addEventListener('start', () => (selbst = true));
  }
  const einpassen = () => {
    if (!mobil || !box || selbst) return;
    const mitte = box.getCenter(new THREE.Vector3());
    const mass = box.getSize(new THREE.Vector3());
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const abstand = Math.max((mass.y * 1.16) / 2 / t, (mass.x * 1.05) / 2 / (t * camera.aspect)) + mass.z * 0.3;
    controls.target.set(0, mitte.y - mass.y * 0.02, 0);
    controls.maxDistance = Math.max(4, abstand * 1.5);
    camera.position.sub(controls.target).setY(0).setLength(abstand).add(controls.target);
  };

  const resize = () => {
    const w = container.clientWidth || 600;
    const h = container.clientHeight || 600;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    einpassen();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (sewing) {
      sewing = !model.sim.step(40);
      if (!sewing) {
        model.update();
        box = new THREE.Box3().setFromObject(model.group);
        einpassen();
        shadow = floorShadow(scene, model.group);
        model.group.visible = true;
      }
    }
    controls.update();
    renderer.render(scene, camera);
  };
  loop();

  const api = {
    renderer,
    scene,
    get ready() {
      return !sewing;
    },
    setView(name) {
      controls.autoRotate = false;
      const dd = camera.position.distanceTo(controls.target);
      const dir = { vorne: [0, 0.05, 1], hinten: [0, 0.05, -1], links: [1, 0.05, 0], rechts: [-1, 0.05, 0], schraeg: [0.6, 0.15, 0.8] }[name];
      const l = Math.hypot(...dir);
      camera.position.set((dir[0] / l) * dd, (dir[1] / l) * dd + controls.target.y, (dir[2] / l) * dd);
    },
    // Bild des fertigen Polos (mit Kragen) von vorne und hinten nebeneinander – für Bestellung und Mail.
    // Eigene Kamera und eigenes Bildformat, die Ansicht des Kunden bleibt unverändert.
    async snapshot(size = 900) {
      while (sewing) await new Promise((r) => setTimeout(r, 100));
      const cam = new THREE.PerspectiveCamera(32, 3 / 4, 0.01, 20);
      const old = renderer.getSize(new THREE.Vector2());
      const oldRatio = renderer.getPixelRatio();
      const out = document.createElement('canvas');
      out.width = size * 1.5;
      out.height = size;
      const octx = out.getContext('2d');
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, out.width, out.height);
      const bg = scene.background;
      scene.background = new THREE.Color('#ffffff');
      renderer.setPixelRatio(1);
      renderer.setSize(size * 0.75, size, false);
      if (shadow) shadow.visible = false; // Bestellbild: sauber auf Weiss
      for (const [i, z] of [1, -1].entries()) {
        cam.position.set(0, 0.07, 2.35 * z);
        cam.lookAt(0, 0.02, 0);
        renderer.render(scene, cam);
        octx.drawImage(renderer.domElement, i * size * 0.75, 0);
      }
      scene.background = bg;
      if (shadow) shadow.visible = true;
      renderer.setPixelRatio(oldRatio);
      renderer.setSize(old.x, old.y, false);
      renderer.render(scene, camera);
      return new Promise((r) => out.toBlob(r, 'image/jpeg', 0.9));
    },
    toggleRotate() {
      controls.autoRotate = !controls.autoRotate;
      return controls.autoRotate;
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) {
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  // Kurz antippen (nicht drehen): meldet das Schnittteil und die Stelle darauf (0…1)
  let tipp = null;
  let finger = 0;
  renderer.domElement.addEventListener('pointerdown', (ev) => { finger++; tipp = finger === 1 ? [ev.clientX, ev.clientY, ev.timeStamp] : null; });
  const ende = () => { finger = Math.max(0, finger - 1); };
  renderer.domElement.addEventListener('pointercancel', () => { ende(); tipp = null; });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    ende();
    const t = tipp;
    tipp = null;
    if (!t || sewing || !api.onTap || Math.hypot(ev.clientX - t[0], ev.clientY - t[1]) > 10 || ev.timeStamp - t[2] > 600) return;
    const r = renderer.domElement.getBoundingClientRect();
    const strahl = new THREE.Raycaster();
    strahl.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), camera);
    const h = strahl.intersectObjects(model.group.children.filter((m) => m.visible), false)[0];
    if (h?.uv) api.onTap(h.object.name, h.uv.x, h.uv.y);
  });
  return api;
}
