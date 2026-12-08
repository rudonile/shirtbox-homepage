// ShirtBOX R15 – fotorealistische 3D-Vorschau des Oversize T-Shirts (Three.js r170, MIT-Lizenz, lokal als three-r170.min.js –
// wird von der eigenen Homepage geladen, kein fremder Server, keine Lizenzkosten).
//
// Nur das Oversize T-Shirt nutzt diese Datei. Sie bekommt die FLACHEN DRUCKTEILE aus oversize-flat.js
// (front, back, sleeveL, sleeveR, bg) – also genau die Grafiken, die auch in die Druckdateien gehen – und legt sie per
// UV-Mapping auf das 3D-Modell aus oversize-3d-modell.js. Keine KI, keine zusätzliche Grafik, keine laufenden Kosten.
// Der Kunde sieht nur das fertige Shirt, nie ein Schnittmuster.
//
//   Oversize3D.supported()               -> true, wenn das Gerät WebGL2 kann (sonst bleibt die bisherige Bildvorschau)
//   Oversize3D.snapshot(parts)           -> PNG (1536 x 1024, vorne links / hinten rechts, wie bisher) für Karten,
//                                           Warenkorb, Bestellung und Mail
//   Oversize3D.show(stage, parts | null) -> drehbare 360°-Ansicht über dem Vorschaubild ein- bzw. ausblenden
(() => {
  'use strict';
  const VERSION = 'r16';
  const SCRIPT = document.currentScript?.src || location.href;
  const url = p => new URL(p, SCRIPT).href;
  const THREE_URL = url('three-r170.min.js?v=0.170.0');   // im Hauptordner: Cloudflare kopiert nur Hauptordner + bilder/anleitung/videos/schrift
  const BG = '#6c6c6c';                         // Grau der bisherigen Oversize-Vorlage
  const MAX_TEX = 2048;                         // reicht für scharfe Vorschau, passt auf jedes Handy/Tablet
  const PART_KEYS = ['front', 'back', 'sleeveL', 'sleeveR', 'bg'];   // bedruckte Teile (Bilder); Polo zusätzlich: Knopfleiste einfarbig
  // R16: gleiche Ansicht für das Polo-Shirt (polo-3d-modell.js). modell = 'oversize' (Standard) oder 'polo'.
  // R17: T-Shirt, Zip-Shirt und Hoodie (shirt-3d-modell.js) – nur noch zum Rendern der leeren Vorlagen (*-vorlage-3d.jpg).
  const MODELL = m => m === 'polo' ? window.PoloModell : ['tshirt', 'zip', 'hoodie'].includes(m) ? window.ShirtModell.modell(m) : window.OversizeModell;
  const RIB = ['bg', 'band', 'cuffL', 'cuffR'];

  let threeP = null;
  // Three.js wird erst geladen, wenn ein Oversize-Shirt gezeigt wird (andere Modelle laden nichts zusätzlich).
  const loadThree = () => threeP || (threeP = new Promise((res, rej) => {
    if (window.THREE?.WebGLRenderer) return res(window.THREE);
    const s = document.createElement('script'); s.src = THREE_URL; s.async = true;
    s.onload = () => window.THREE?.WebGLRenderer ? res(window.THREE) : rej(Error('Three.js fehlt'));
    s.onerror = () => rej(Error('Three.js konnte nicht geladen werden'));
    document.head.append(s);
  }).catch(e => { threeP = null; throw e; }));

  let supportCache = null;
  function supported() {
    if (supportCache !== null) return supportCache;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      supportCache = !!gl && typeof createImageBitmap === 'function';
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { supportCache = false; }
    return supportCache;
  }
  // nur sehr schwache Geräte bekommen ein leichteres Modell ohne Schatten
  const lowEnd = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency || 4) <= 2;

  // ------------------------------------------------------------------ Stoffstruktur (prozedural, keine Bilddateien)
  function knitCanvas() {                          // Single-Jersey: feine Maschenreihen
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), img = x.createImageData(N, N), h = new Float32Array(N * N);
    const R = (i, j) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s); };
    const cols = 32, rows = 44;                    // Maschen pro Kachel
    for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) {
      const u = xx / N * cols, v = y / N * rows, fu = u - Math.floor(u), fv = v - Math.floor(v);
      const leg = Math.abs((fu < 0.5 ? fu : 1 - fu) * 2 - 0.5 - (fv - 0.5) * 0.55 * (fu < 0.5 ? 1 : -1));
      h[y * N + xx] = Math.max(0, 1 - leg * 2.2) * 0.8 + R(Math.floor(u), Math.floor(v)) * 0.25 + R(xx, y) * 0.08;
    }
    toNormal(h, N, img, 2.2); x.putImageData(img, 0, 0); return c;
  }
  function ribCanvas() {                           // Rippbündchen am Kragen
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), img = x.createImageData(N, N), h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) h[y * N + xx] = Math.pow(Math.abs(Math.sin(xx / N * Math.PI * 8)), 0.6) + Math.sin(y / N * Math.PI * 40) * 0.05;
    toNormal(h, N, img, 3.5); x.putImageData(img, 0, 0); return c;
  }
  function toNormal(h, N, img, k) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const l = h[y * N + (x + N - 1) % N], r = h[y * N + (x + 1) % N], t = h[((y + N - 1) % N) * N + x], b = h[((y + 1) % N) * N + x];
      let nx = (l - r) * k, ny = (b - t) * k, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
      const i = (y * N + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
  }

  // ------------------------------------------------------------------ Studio-Licht (nach RoomEnvironment von three.js, MIT)
  function studioEnvironment(T, renderer) {
    const s = new T.Scene(), g = new T.BoxGeometry(); g.deleteAttribute('uv');
    const room = new T.Mesh(g, new T.MeshStandardMaterial({side: T.BackSide, color: 0x9a9a9a}));
    room.position.set(-0.757, 13.219, 0.717); room.scale.set(31.713, 28.305, 28.591); s.add(room);
    const bulb = new T.PointLight(0xffffff, 700, 28, 2); bulb.position.set(0.418, 16.199, 0.3); s.add(bulb);
    const panel = (i, p, sc) => { const m = new T.Mesh(g, new T.MeshBasicMaterial()); m.material.color.setScalar(i); m.position.set(...p); m.scale.set(...sc); s.add(m); };
    panel(42, [-16.116, 14.37, 8.208], [0.1, 2.428, 2.739]);   // Softbox links vorne
    panel(30, [-16.109, 18.021, -8.207], [0.1, 2.425, 2.751]);
    panel(17, [14.904, 12.198, -1.832], [0.15, 4.265, 6.331]);  // Aufheller rechts
    panel(48, [-0.462, 8.89, 14.52], [4.38, 5.441, 0.088]);     // grosse Fläche vorne
    panel(20, [3.235, 11.486, -12.541], [2.5, 2.0, 0.1]);       // hinten
    panel(80, [0, 20, 0], [1, 0.1, 1]);                         // oben
    const pm = new T.PMREMGenerator(renderer), env = pm.fromScene(s, 0.04).texture;
    pm.dispose(); s.traverse(o => o.isMesh && o.material.dispose()); g.dispose();
    return env;
  }

  // ------------------------------------------------------------------ Szene mit Shirt
  class ShirtScene {
    constructor(T, canvas, {alpha = true, preserve = false, shadows = true, modell = 'oversize'} = {}) {
      this.T = T; this.modell = modell;
      const r = this.renderer = new T.WebGLRenderer({canvas, antialias: true, alpha, preserveDrawingBuffer: preserve, powerPreference: 'high-performance'});
      r.outputColorSpace = T.SRGBColorSpace;
      r.toneMapping = T.NeutralToneMapping;          // erhält die Druckfarben möglichst neutral
      r.toneMappingExposure = 0.85;
      r.setClearColor(0x000000, 0);
      r.shadowMap.enabled = shadows; r.shadowMap.type = T.PCFSoftShadowMap;
      this.scene = new T.Scene();
      this.scene.environment = studioEnvironment(T, r);
      this.scene.environmentIntensity = 0.62;
      const key = new T.DirectionalLight(0xffffff, 2.1); key.position.set(-120, 120, 135);
      key.castShadow = shadows; key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, {left: -70, right: 70, top: 70, bottom: -70, near: 20, far: 450});
      key.shadow.bias = -0.0004; key.shadow.normalBias = 0.35; key.shadow.radius = 4;
      key.target.position.set(0, 38, 0); this.scene.add(key, key.target);
      const rim = new T.DirectionalLight(0xeef3ff, 0.7); rim.position.set(110, 60, -130); this.scene.add(rim);
      const fill = new T.DirectionalLight(0xffffff, 0.35); fill.position.set(140, 20, 120); this.scene.add(fill);
      this.camera = new T.PerspectiveCamera(22, 1, 10, 2000);
      this.group = new T.Group(); this.scene.add(this.group);
      this.target = new T.Vector3(0, 35.5, 0);
      this.dist = 330; this.pitch = 0.07; this.zoom = 0.97; this.padTop = 0; this.padBottom = 0;
      const knit = new T.CanvasTexture(knitCanvas()), rib = new T.CanvasTexture(ribCanvas());
      for (const t of [knit, rib]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.NoColorSpace; t.anisotropy = 4; }
      this.knit = knit; this.rib = rib;
      this.textures = []; this.meshes = [];
    }
    buildModel() {
      const T = this.T, M = MODELL(this.modell).build({aufloesung: lowEnd() ? 0.65 : 1});
      this.model = M;
      const b = M.box; this.target.set(0, (b.y[0] + b.y[1]) / 2, 0);
      for (const key of Object.keys(M.parts)) {
        const p = M.parts[key], g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(p.position, 3));
        g.setAttribute('uv', new T.BufferAttribute(p.uv, 2));
        const col = new Float32Array(p.shade.length * 3); for (let i = 0; i < p.shade.length; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = p.shade[i];
        g.setAttribute('color', new T.BufferAttribute(col, 3));
        g.setIndex(p.index); g.computeVertexNormals();
        const isRib = RIB.includes(key), [cmW, cmH] = M.masse.teile?.[key] || (isRib ? M.masse.teil.kragen : key.startsWith('sleeve') ? M.masse.teil.aermel : key === 'placket' ? [4, 14] : M.masse.teil.rumpf);
        const nrm = (isRib ? this.rib : this.knit).clone(); nrm.needsUpdate = true;
        // Struktur in echter Grösse: eine Kachel = 4 cm Stoff (Rippe: 2.4 cm)
        nrm.repeat.set(cmW / (isRib ? 2.4 : 4), cmH / (isRib ? 7 : 4));
        const nScale = key === 'placket' ? 0.12 : 0.28;
        const mat = new T.MeshPhysicalMaterial({
          color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0,
          sheen: 0.55, sheenRoughness: 0.7, sheenColor: new T.Color(0xffffff),
          normalMap: nrm, normalScale: new T.Vector2(nScale, nScale), side: T.DoubleSide, envMapIntensity: 1
        });
        // Innenseite: Stoff von innen (Druck schimmert nur leicht durch, etwas dunkler) statt gespiegeltem Motiv.
        if (p.beidseitig) mat.customProgramCacheKey = () => 'sbx-fabric2';   // Polo-Kragen: beide Seiten bedruckt
        else mat.onBeforeCompile = sh => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  if ( !gl_FrontFacing ) sampledDiffuseColor.rgb = mix( vec3( 0.86 ), sampledDiffuseColor.rgb, 0.16 ) * 0.72;
  diffuseColor *= sampledDiffuseColor;
#endif`);
        };
        if (!p.beidseitig) mat.customProgramCacheKey = () => 'sbx-fabric';
        if (p.einfarbig) { mat.vertexColors = true; this.solid = mat; }
        const mesh = new T.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.name = key;
        this.group.add(mesh); this.meshes.push(mesh); this.textures.push(nrm);
      }
    }
    async setParts(parts) {
      const T = this.T; if (!this.model) this.buildModel();
      const old = this.maps || [];
      const maps = await Promise.all(this.meshes.map(m => m.name === 'placket' ? null : partTexture(T, parts?.[m.name], this.renderer)));
      this.meshes.forEach((m, i) => { m.material.map = maps[i]; m.material.needsUpdate = true; });
      // Knopfleiste (Polo): einfarbig in der Grundfarbe des Shirts (parts.placket = CSS-Farbe), sonst weiss
      if (this.solid) this.solid.color.set(typeof parts?.placket === 'string' ? parts.placket : '#ffffff');
      old.forEach(t => t && t.dispose()); this.maps = maps;
    }
    size(w, h, ratio) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    frame(yaw) {
      this.group.rotation.y = yaw;
      // Abstand so, dass das ganze Shirt (inkl. Ärmel) ins Bild passt – auch bei schmalem Hochformat
      const box = this.model.box, w = box.x[1] - box.x[0] + 6, h = box.y[1] - box.y[0] + 8;
      // padTop/padBottom: Anteil der Bildhöhe, der für Hinweis und Knöpfe frei bleibt
      const free = Math.max(0.5, 1 - this.padTop - this.padBottom), tv = Math.tan(this.camera.fov * Math.PI / 360);
      const need = Math.max(h / 2 / (tv * free), w / 2 / (tv * this.camera.aspect));
      const d = need * 1.04 / this.zoom + 14, p = this.pitch, shift = d * tv * (this.padBottom - this.padTop);
      const tgt = this.target.clone(); tgt.y -= shift;
      this.camera.position.set(tgt.x, tgt.y + Math.sin(p) * d, tgt.z + Math.cos(p) * d);
      this.camera.lookAt(tgt);
      this.renderer.render(this.scene, this.camera);
    }
    dispose() {
      this.meshes.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
      (this.maps || []).forEach(t => t && t.dispose()); this.textures.forEach(t => t.dispose()); this.knit.dispose(); this.rib.dispose();
      this.scene.environment?.dispose(); this.renderer.dispose();
    }
  }

  async function partTexture(T, blob, renderer) {
    const c = document.createElement('canvas');
    if (!(blob instanceof Blob)) { c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); }
    else {
      const bmp = await createImageBitmap(blob), s = Math.min(1, MAX_TEX / Math.max(bmp.width, bmp.height));
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }

  // ------------------------------------------------------------------ Standbild für Karten, Warenkorb, Bestellung, Mail
  const shots = {};
  async function snapshot(parts, modell = 'oversize') {
    if (!supported()) throw Error('Kein WebGL2');
    const T = await loadThree();
    const W = 1536, H = 1024, half = W / 2;
    let shot = shots[modell];
    if (!shot) { const c = document.createElement('canvas'); shot = shots[modell] = new ShirtScene(T, c, {preserve: true, modell}); }
    shot.pitch = 0.05; shot.zoom = 1.1;
    await shot.setParts(parts);
    shot.size(half, H, 1);
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const x = out.getContext('2d');
    // Hintergrund wie bisherige Vorlage: gleichmässiges Grau mit leichter Aufhellung in der Mitte
    x.fillStyle = BG; x.fillRect(0, 0, W, H);
    for (const cx of [half / 2, half * 1.5]) { const g = x.createRadialGradient(cx, H * 0.48, 40, cx, H * 0.48, H * 0.62); g.addColorStop(0, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    shot.frame(0); x.drawImage(shot.renderer.domElement, 0, 0);
    shot.frame(Math.PI); x.drawImage(shot.renderer.domElement, half, 0);
    return new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(Error('Vorschau konnte nicht erstellt werden.')), 'image/png'));
  }

  // ------------------------------------------------------------------ Drehbare 360°-Ansicht über dem Vorschaubild
  let view = null;
  const CSS = `
.sbx3d{position:absolute;z-index:3;overflow:hidden;border-radius:inherit;background:${BG};touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab;opacity:0;transition:opacity .35s}
.sbx3d.is-ready{opacity:1}.sbx3d.is-drag{cursor:grabbing}
.sbx3d canvas{display:block;width:100%;height:100%}
.sbx3d-bar{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);display:flex;gap:6px;flex-wrap:nowrap}
.sbx3d-bar button{font:600 13px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:rgba(255,255,255,.92);border:0;border-radius:999px;padding:8px 12px;box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer;white-space:nowrap}
.sbx3d-bar button[aria-pressed=true]{background:#111827;color:#fff}
.sbx3d-hint{position:absolute;left:50%;top:10px;transform:translateX(-50%);font:600 12px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:rgba(0,0,0,.45);padding:6px 10px;border-radius:999px;pointer-events:none;transition:opacity .6s;white-space:nowrap}
@media (max-width:420px){.sbx3d-bar button{padding:7px 10px;font-size:12px}}
.studio-preview .studio-loader{z-index:4}
.studio-preview.has-3d figcaption span{display:none}
.studio-preview.has-3d figcaption::before{content:"3D-Ansicht · 360° drehbar"}
html[lang=en] .studio-preview.has-3d figcaption::before{content:"3D view · rotate 360°"}`;

  class Viewer {
    constructor(T, host, picture, modell = 'oversize') {
      this.T = T; this.host = host; this.picture = picture; this.modell = modell;
      if (!document.getElementById('sbx3d-css')) { const st = document.createElement('style'); st.id = 'sbx3d-css'; st.textContent = CSS; document.head.append(st); }
      const el = this.el = document.createElement('div'); el.className = 'sbx3d';
      el.setAttribute('role', 'img');
      const en = document.documentElement.lang === 'en';
      const nm = modell === 'polo' ? (en ? 'polo shirt' : 'Polo-Shirts') : (en ? 'oversize T-shirt' : 'Oversize T-Shirts');
      el.setAttribute('aria-label', en ? `3D preview of your ${nm}, drag to rotate` : `3D-Vorschau Ihres ${nm}, zum Drehen ziehen`);
      const canvas = document.createElement('canvas'); el.append(canvas);
      const hint = this.hint = document.createElement('div'); hint.className = 'sbx3d-hint'; hint.textContent = en ? '↔ Drag to rotate 360°' : '↔ Zum Drehen ziehen (360°)';
      const bar = document.createElement('div'); bar.className = 'sbx3d-bar';
      const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', e => { e.stopPropagation(); fn(b); }); bar.append(b); return b; };
      // R15.1: zurück zum KI-Bild (nur sichtbar, wenn es ein KI-Bild gibt)
      this.backBtn = btn(en ? '🖼 Picture' : '🖼 Bild', () => this.onClose?.());
      this.backBtn.hidden = true;
      btn(en ? 'Front' : 'Vorne', () => this.turnTo(0));
      btn(en ? 'Back' : 'Hinten', () => this.turnTo(Math.PI));
      this.spinBtn = btn('360°', b => { this.spin = !this.spin; b.setAttribute('aria-pressed', String(this.spin)); this.kick(); });
      this.spinBtn.setAttribute('aria-pressed', 'false');
      el.append(hint, bar);
      host.append(el);
      this.scene = new ShirtScene(T, canvas, {shadows: !lowEnd(), modell});
      this.yaw = -0.5; this.vel = 0; this.goal = 0; this.spin = false; this.raf = 0;
      this.place(); this.ro = new ResizeObserver(() => { this.place(); this.kick(); }); this.ro.observe(host); this.ro.observe(picture);
      this.bindPointer();
      this.onVis = () => { if (document.hidden) this.stop(); else this.kick(); }; document.addEventListener('visibilitychange', this.onVis);
    }
    place() {
      // genau über das bisherige Vorschaubild legen (gleiche Grösse und Position)
      const p = this.picture, el = this.el;
      el.style.left = p.offsetLeft + 'px'; el.style.top = p.offsetTop + 'px';
      el.style.width = p.offsetWidth + 'px'; el.style.height = p.offsetHeight + 'px';
      const w = Math.max(2, p.offsetWidth), h = Math.max(2, p.offsetHeight);
      this.scene.size(w, h, Math.min(window.devicePixelRatio || 1, lowEnd() ? 1.5 : 2));
      // Platz für Knöpfe unten und Hinweis oben, damit nichts das Shirt verdeckt
      const bar = this.el.querySelector('.sbx3d-bar');
      this.scene.padBottom = Math.min(0.3, ((bar?.offsetHeight || 34) + 16) / h);
      this.scene.padTop = Math.min(0.08, 10 / h);    // der Hinweis oben verschwindet nach wenigen Sekunden
    }
    bindPointer() {
      const el = this.el, pts = new Map(); let lastX = 0, lastT = 0, pinch = 0;
      el.addEventListener('pointerdown', e => {
        if (e.target.closest('button')) return;
        pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); el.setPointerCapture?.(e.pointerId);
        lastX = e.clientX; lastT = performance.now(); this.drag = true; this.goal = null; this.vel = 0; this.spin = false; this.spinBtn.setAttribute('aria-pressed', 'false');
        el.classList.add('is-drag'); this.hint.style.opacity = '0';
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y) / this.scene.zoom; }
      });
      el.addEventListener('pointermove', e => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
        if (pts.size === 2) { const [a, b] = [...pts.values()]; this.scene.zoom = Math.max(1, Math.min(2.4, Math.hypot(a.x - b.x, a.y - b.y) / pinch)); this.kick(); return; }
        const now = performance.now(), dx = e.clientX - lastX, k = 6.2 / Math.max(320, el.clientWidth);
        this.yaw += dx * k; this.vel = dx * k / Math.max(8, now - lastT) * 16; lastX = e.clientX; lastT = now; this.kick();
      });
      const up = e => { pts.delete(e.pointerId); if (!pts.size) { this.drag = false; el.classList.remove('is-drag'); this.kick(); } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
      el.addEventListener('dblclick', () => { this.scene.zoom = this.scene.zoom > 1.2 ? 1 : 1.7; this.kick(); });
    }
    turnTo(a) { const tau = Math.PI * 2; let d = ((a - this.yaw) % tau + tau * 1.5) % tau - Math.PI; this.goal = this.yaw + d; this.spin = false; this.spinBtn.setAttribute('aria-pressed', 'false'); this.vel = 0; this.kick(); }
    kick() { if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(t => this.tick(t)); }
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
    tick() {
      this.raf = 0;
      let moving = false;
      if (this.spin) { this.yaw += 0.012; moving = true; }
      else if (this.goal != null) { const d = this.goal - this.yaw; this.yaw += d * 0.12; if (Math.abs(d) < 0.002) { this.yaw = this.goal; this.goal = null; } else moving = true; }
      else if (!this.drag && Math.abs(this.vel) > 0.0004) { this.yaw += this.vel; this.vel *= 0.93; moving = true; }
      this.scene.frame(this.yaw);
      if (moving || this.drag) this.kick();
    }
    async show(parts) {
      const token = this.token = {};
      await this.scene.setParts(parts);
      if (token !== this.token) return;
      // kurzer Dreh-Einstieg (zeigt, dass man drehen kann), endet vorne
      this.yaw = -0.55; this.turnTo(0); this.hint.style.opacity = '1';
      this.el.hidden = false; this.host.classList.add('has-3d'); requestAnimationFrame(() => this.el.classList.add('is-ready'));
      clearTimeout(this.hintTimer); this.hintTimer = setTimeout(() => { this.hint.style.opacity = '0'; }, 4500);
    }
    hide() { this.token = {}; this.el.classList.remove('is-ready'); this.el.hidden = true; this.host.classList.remove('has-3d'); this.stop(); }
  }

  // R15.1: Zuerst wird das Vorschaubild gezeigt (von der KI gemalt; klappte das nicht, das 3D-Standbild).
  // Die drehbare 3D-Ansicht öffnet sich per Knopf "In 3D drehen" und hat einen Knopf "Bild" zurück.
  const preferPicture = () => {};   // Schnittstelle für oversize-flat.js (Bild wird ohnehin immer zuerst gezeigt)
  const LAUNCH_CSS = `
.sbx3d-open{position:absolute;z-index:3;transform:translateX(-50%);font:600 13px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:rgba(255,255,255,.94);border:0;border-radius:999px;padding:9px 14px;box-shadow:0 1px 5px rgba(0,0,0,.28);cursor:pointer;white-space:nowrap}
.sbx3d-open:hover{background:#fff}.sbx3d-open[hidden]{display:none}
@media (max-width:420px){.sbx3d-open{padding:8px 11px;font-size:12px}}`;
  let launcher = null;
  function placeLauncher(picture) {
    if (!launcher) return;
    launcher.style.left = (picture.offsetLeft + picture.offsetWidth / 2) + 'px';
    launcher.style.top = (picture.offsetTop + picture.offsetHeight - (launcher.offsetHeight || 34) - 10) + 'px';
  }
  // R16: parts = fertige Druckteile ODER null + prepare(): Druckteile werden erst beim Klick auf „In 3D drehen“
  // erstellt (spart KI-Bilder, solange der Kunde die 3D-Ansicht nicht braucht). Die erstellten Teile werden
  // fürs Bestellen weiterverwendet (kein zweites Mal).
  function showLauncher(host, picture, parts, opt) {
    if (!document.getElementById('sbx3d-open-css')) { const st = document.createElement('style'); st.id = 'sbx3d-open-css'; st.textContent = LAUNCH_CSS; document.head.append(st); }
    const en = document.documentElement.lang === 'en', label = en ? '🔄 Rotate in 3D' : '🔄 In 3D drehen';
    if (!launcher || launcher.parentElement !== host) {
      launcher?.remove();
      launcher = document.createElement('button'); launcher.type = 'button'; launcher.className = 'sbx3d-open';
      host.append(launcher);
      new ResizeObserver(() => placeLauncher(picture)).observe(picture);
    }
    const key = lastParts;
    launcher.textContent = label; launcher.disabled = false;
    launcher.onclick = async e => {
      e.stopPropagation();
      let p = parts;
      if (!p && opt.prepare) {
        launcher.disabled = true; launcher.textContent = en ? '⏳ Preparing 3D view (approx. 1 min) …' : '⏳ 3D-Ansicht wird vorbereitet (ca. 1 Min.) …'; placeLauncher(picture);
        try { p = await opt.prepare(); } catch (err) { console.warn('3D-Teile konnten nicht erstellt werden:', err); p = null; }
        if (lastParts !== key) return;
        launcher.disabled = false; launcher.textContent = label; placeLauncher(picture);
        if (!p) { launcher.textContent = en ? '⚠️ 3D not available – try again' : '⚠️ 3D gerade nicht möglich – nochmals versuchen'; placeLauncher(picture); return; }
        parts = p;
      }
      open3D(picture, p, true, opt.modell, key);
    };
    launcher.hidden = false; placeLauncher(picture); showNote(host);
  }
  const hideLauncher = () => { if (launcher) launcher.hidden = true; if (note) note.hidden = true; };
  // R15.1: ehrlicher Hinweis zum Druck (Hintergründe werden für den Druck flach neu aufgebaut).
  let note = null;
  function showNote(host) {
    if (!note) {
      note = document.createElement('p'); note.className = 'sbx-druck-hinweis';
      note.style.cssText = 'margin:6px 4px 0;font:12.5px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#9aa3b2;text-align:center';
      note.textContent = document.documentElement.lang === 'en'
        ? 'Note: Backgrounds such as clouds or patterns may be arranged slightly differently in print than in this preview. Motifs, colours and positions stay the same.'
        : 'Hinweis: Hintergründe wie Wolken oder Muster können im Druck leicht anders verteilt sein als im Vorschaubild. Motive, Farben und Positionen bleiben gleich.';
    }
    if (note.previousElementSibling !== host) host.after(note);
    note.hidden = false;
  }

  async function open3D(picture, parts, withBack, modell = 'oversize', key = parts) {
    try {
      const T = await loadThree();
      if (lastParts !== key) return;
      const host = picture.parentElement;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      if (view && (view.host !== host || view.modell !== modell)) { view.hide(); view.el.remove(); view.ro?.disconnect(); view.scene.dispose(); view = null; }
      if (!view) view = new Viewer(T, host, picture, modell);
      view.backBtn.hidden = !withBack;
      view.onClose = () => { view.hide(); showLauncher(host, picture, parts, {modell}); };
      if (launcher) launcher.hidden = true;
      await view.show(parts);
    } catch (e) { console.warn('3D-Vorschau nicht verfügbar, Bildvorschau bleibt:', e); view?.hide(); hideLauncher(); }
  }

  let lastParts = null;
  // show(stage, parts, {modell, prepare}) – parts: fertige Druckteile (Blobs) oder null mit prepare()
  async function show(stage, parts, opt = {}) {
    const picture = stage?.querySelector('#studio-image, img'), modell = opt.modell || 'oversize';
    const ok = parts && PART_KEYS.every(k => parts[k] instanceof Blob);
    if ((!ok && !opt.prepare) || !supported() || !picture) { lastParts = null; view?.hide(); hideLauncher(); return; }
    const key = ok ? parts : opt.prepare;
    if (key === lastParts && ((view && !view.el.hidden) || (launcher && !launcher.hidden))) return;
    lastParts = key;
    const host = picture.parentElement;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    view?.hide(); showLauncher(host, picture, ok ? parts : null, {modell, prepare: ok ? null : opt.prepare});
  }

  window.Oversize3D = {supported, snapshot, show, preferPicture, load: loadThree, version: VERSION, _ShirtScene: () => loadThree().then(T => (c, o) => new ShirtScene(T, c, o))};
  window.Shirt3D = window.Oversize3D;
})();
