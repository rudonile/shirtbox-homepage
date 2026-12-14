// 3D-Vorschau: Die bedruckten Original-Schnittteile werden virtuell
// zusammengenäht und fallen über eine unsichtbare Puppe (siehe sim3d.js).
// Jede Textur ist exakt das Schnittteil, das auch gedruckt wird.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { renderPiece } from './pd-render.js?v=27';
import { buildGarment, createSim } from './pd-sim3d.js?v=27';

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
      map: pieceTexture(piece, design, id === 'front' && pattern.model !== 'tshirt' ? placketPainter(pattern, design) : null),
      side: THREE.DoubleSide,
      roughness: 1,
      metalness: 0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (id === g.collarId) collarMesh = mesh;
    group.add(mesh);
    meshes.push({ ms, geo });
  }

  const P = g.P;
  const update = () => {
    for (const { ms, geo } of meshes) {
      const pos = geo.attributes.position.array;
      pos.set(P.subarray(ms.offset * 3, (ms.offset + ms.uv2d.length) * 3));
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    }
    collarMesh.visible = sim.collarOn;
  };
  update();

  group.scale.setScalar(0.001);
  group.position.y = -g.m.H_hps * 0.0005;
  return { group, sim, update };
}

export function openViewer(container, pattern, design) {
  // Leere Vorschau: durchsichtiger Hintergrund, damit CSS einen feinen schwarzen Umriss ums weisse Shirt zeichnen kann
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: !!design.outline });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);
  if (design.outline) renderer.domElement.classList.add('outlineShirt');

  const scene = new THREE.Scene();
  scene.background = design.outline ? null : new THREE.Color('#eef0f3');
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

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.02, 0);
  controls.minDistance = 0.6;
  controls.maxDistance = 4;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.4;
  renderer.domElement.addEventListener('pointerdown', () => (controls.autoRotate = false));

  const resize = () => {
    const w = container.clientWidth || 600;
    const h = container.clientHeight || 600;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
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
      for (const [i, z] of [1, -1].entries()) {
        cam.position.set(0, 0.07, 2.35 * z);
        cam.lookAt(0, 0.02, 0);
        renderer.render(scene, cam);
        octx.drawImage(renderer.domElement, i * size * 0.75, 0);
      }
      scene.background = bg;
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
  return api;
}
