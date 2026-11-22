// Panggung 3D: model HRA (jantung + pembuluh), mode kuis sinar-X dan mode Jelajah berwarna,
// tampilan utama + dua miniatur (scissor) dalam satu renderer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const VIEWS = {
  ant: [0, 0.18, 1], post: [0, 0.18, -1], left: [1, 0.15, 0.25], right: [-1, 0.15, 0.25],
  sup: [0, 1, 0.45], inf: [0, -1, 0.5],
};
const MINIS = {
  ant: ['left', 'post'], post: ['ant', 'right'], left: ['ant', 'post'], right: ['ant', 'post'],
  sup: ['ant', 'left'], inf: ['ant', 'post'],
};
const CAT_COLOR = {
  chamber: 0xc65a4e, artery: 0xd8322f, vein: 0x3767d6, pa: 0x4d7fe0, pv: 0xd9534f,
  valve: 0xefe0bd, muscle: 0xb04a42, septum: 0xa3463f,
};
const CAT_OPACITY = { chamber: 0.28, septum: 0.55 };
const HEART_NODES = ['left_cardiac_atrium', 'right_cardiac_atrium', 'heart_right_ventricle', 'heart_left_ventricle'];

function haloMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xff3b3b) }, uInflate: { value: 0.035 }, uAlpha: { value: 0.35 } },
    vertexShader: `uniform float uInflate; varying vec3 vN; varying vec3 vV;
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vec3 wn = normalize(mat3(modelMatrix) * normal);
        wp.xyz += wn * uInflate; vec4 mv = viewMatrix * wp; vN = normalize(mat3(viewMatrix) * wn); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec3 vN; varying vec3 vV;
      void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uColor, uAlpha * (0.35 + 0.65 * f)); }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  });
}

function xrayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xdfe6ee) }, uBase: { value: 0.035 }, uRim: { value: 0.55 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uBase; uniform float uRim; varying vec3 vN; varying vec3 vV;
      void main(){ float r = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = uBase + uRim*pow(r, 2.2); gl_FragColor = vec4(uColor, a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

export class Stage {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setScissorTest(false);
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'stage-canvas';
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 1.8); d1.position.set(2, 3, 4); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.7); d2.position.set(-3, -1, -2); this.scene.add(d2);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
    this.miniCams = [new THREE.PerspectiveCamera(32, 1, 0.01, 50), new THREE.PerspectiveCamera(32, 1, 0.01, 50)];
    this.controls = new OrbitControls(this.cam, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.8;
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.meshes = new Map(); this.xray = xrayMaterial();
    this.targetMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff1a1a, emissiveIntensity: 0.35, roughness: 0.45, metalness: 0.0 });
    this.atlasMats = {};
    for (const [k, c] of Object.entries(CAT_COLOR)) {
      const op = CAT_OPACITY[k] ?? 1;
      this.atlasMats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, transparent: op < 1, opacity: op, depthWrite: op >= 1, side: op < 1 ? THREE.DoubleSide : THREE.FrontSide });
    }
    this.selMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb800, emissiveIntensity: 0.45, roughness: 0.4 });
    this.halo = haloMaterial(); this.halos = [];
    this.setTheme(true);
    this.mode = 'atlas'; this.targets = new Set(); this.minisOn = false; this.miniEls = [];
    this.focusCenter = new THREE.Vector3(); this.miniDist = 1; this.miniViews = ['left', 'post'];
    this.spin = 0; this.idleSpin = false; this.tween = null; this.clock = new THREE.Clock();
    this.ray = new THREE.Raycaster(); this.down = null;
    this.renderer.domElement.addEventListener('pointerdown', e => { this.down = [e.clientX, e.clientY]; this.idleSpin = false; });
    this.renderer.domElement.addEventListener('pointerup', e => {
      if (!this.down) return; const dx = e.clientX - this.down[0], dy = e.clientY - this.down[1]; this.down = null;
      if (dx * dx + dy * dy < 25 && this.onPick) this.onPick(this.pick(e));
    });
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  async load(buffer) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await new Promise((res, rej) => loader.parse(buffer, '', res, rej));
    const g = gltf.scene;
    // pusat jantung ke titik asal, skala meter -> desimeter
    g.updateMatrixWorld(true);
    const hb = new THREE.Box3();
    g.traverse(o => { if (o.isMesh && HEART_NODES.some(h => o.name.includes(h))) hb.expandByObject(o); });
    const c = hb.getCenter(new THREE.Vector3());
    this.root.scale.setScalar(10);
    this.root.position.copy(c).multiplyScalar(-10);
    this.root.add(g);
    this.root.updateMatrixWorld(true);
    g.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      const b = new THREE.Box3().setFromObject(o);
      o.userData.box = b; o.userData.center = b.getCenter(new THREE.Vector3());
      this.meshes.set(o.name, o);
    });
    this.heartBox = new THREE.Box3();
    for (const [n, m] of this.meshes) if (HEART_NODES.some(h => n.includes(h))) this.heartBox.union(m.userData.box);
    this.allBox = new THREE.Box3(); for (const m of this.meshes.values()) this.allBox.union(m.userData.box);
    this.heartY = [this.heartBox.min.y - 0.25, this.heartBox.max.y + 0.45];
  }

  /** kategori untuk mewarnai mesh yang tidak punya istilah */
  setCategories(nodeCat) {
    for (const [n, m] of this.meshes) {
      let cat = nodeCat[n];
      if (!cat) cat = /vein|sinus|vena/.test(n) ? 'vein' : 'artery';
      m.userData.cat = cat;
    }
  }

  setTheme(dark) {
    this.miniBg = new THREE.Color(dark ? 0x161a21 : 0xeef1f5);
    if (this.halo) { this.halo.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending; this.halo.needsUpdate = true; }
    this.xray.uniforms.uColor.value.set(dark ? 0xdfe6ee : 0x56606e);
    this.xray.uniforms.uBase.value = dark ? 0.035 : 0.025;
    this.xray.uniforms.uRim.value = dark ? 0.55 : 0.24;
  }
  setTargetColor(cb) {
    this.targetMat.color.set(cb ? 0xffb000 : 0xff3b3b); this.targetMat.emissive.set(cb ? 0xff8c00 : 0xff1a1a);
    this.halo.uniforms.uColor.value.set(cb ? 0xffa000 : 0xff3030);
  }

  setScope(scope) {
    this.scope = scope;
    for (const [, m] of this.meshes) {
      const y = m.userData.center.y;
      m.visible = scope !== 'heart' || (y > this.heartY[0] && y < this.heartY[1]);
    }
  }

  /** mode 'quiz' (sinar-X + target merah) atau 'atlas' (warna kategori, pilihan kuning) */
  apply(mode, targets = []) {
    this.mode = mode; this.targets = new Set(targets);
    for (const h of this.halos) h.removeFromParent(); this.halos = [];
    if (mode === 'quiz') for (const n of targets) {
      const m = this.meshes.get(n); if (!m) continue;
      const h = new THREE.Mesh(m.geometry, this.halo); h.renderOrder = 3; h.raycast = () => {}; m.add(h); this.halos.push(h);
    }
    for (const [n, m] of this.meshes) {
      const isT = this.targets.has(n);
      if (mode === 'quiz') { m.material = isT ? this.targetMat : this.xray; m.renderOrder = isT ? 0 : 1; }
      else { m.material = isT ? this.selMat : this.atlasMats[m.userData.cat] || this.atlasMats.artery; m.renderOrder = isT ? 0 : (m.material.transparent ? 2 : 1); }
    }
  }

  boxOf(nodes) {
    const b = new THREE.Box3();
    for (const n of nodes) { const m = this.meshes.get(n); if (m) b.union(m.userData.box); }
    return b;
  }

  /** arahkan kamera ke target; region = konteks yang ikut dibingkai */
  focus(nodes, view = 'ant', { animate = true } = {}) {
    const tb = this.boxOf(nodes);
    if (tb.isEmpty()) return;
    const tc = tb.getCenter(new THREE.Vector3());
    let region;
    if (this.scope === 'heart') region = this.heartBox.clone().union(tb);
    else {
      region = tb.clone(); const s = region.getSize(new THREE.Vector3());
      const min = 1.25; // desimeter
      region.expandByVector(new THREE.Vector3(Math.max(0, (min - s.x) / 2), Math.max(0, (min - s.y) / 2), Math.max(0, (min - s.z) / 2)));
    }
    const rc = region.getCenter(new THREE.Vector3());
    const look = this.scope === 'heart' ? rc.clone().lerp(tc, 0.35) : tc.clone().lerp(rc, 0.2);
    const size = region.getSize(new THREE.Vector3());
    const radius = size.length() / 2;
    const fov = THREE.MathUtils.degToRad(this.cam.fov);
    const fitH = radius / Math.sin(fov / 2);
    const fitW = radius / Math.sin(Math.atan(Math.tan(fov / 2) * this.cam.aspect));
    const dist = Math.max(fitH, fitW) * (this.scope === 'heart' ? 0.86 : 0.95);
    const dir = new THREE.Vector3(...VIEWS[view] || VIEWS.ant).normalize();
    const pos = look.clone().addScaledVector(dir, dist);
    this.focusCenter.copy(tc); this.miniDist = Math.max(radius / Math.sin(fov / 2) * 0.95, 1.2);
    this.miniViews = MINIS[view] || MINIS.ant; this.spin = 0;
    if (!animate) { this.cam.position.copy(pos); this.controls.target.copy(look); this.controls.update(); return; }
    this.tween = { t: 0, from: this.cam.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: look };
  }

  overview(scope) {
    const b = scope === 'heart' ? this.heartBox : this.allBox;
    const names = [...this.meshes.keys()].filter(n => this.meshes.get(n).visible && b.containsPoint(this.meshes.get(n).userData.center));
    this.focus(names.length ? names : [...this.meshes.keys()], 'ant');
  }

  setMinis(els) { this.miniEls = els || []; this.minisOn = this.miniEls.length > 0; }

  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(p, this.cam);
    const vis = [...this.meshes.values()].filter(m => m.visible);
    const hits = this.ray.intersectObjects(vis, false);
    return hits.length ? hits[0].object.name : null;
  }

  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    if (this.tween) {
      const tw = this.tween; tw.t = Math.min(1, tw.t + dt / 0.6);
      const k = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - (-2 * tw.t + 2) ** 3 / 2;
      this.cam.position.lerpVectors(tw.from, tw.to, k); this.controls.target.lerpVectors(tw.tFrom, tw.tTo, k);
      if (tw.t >= 1) this.tween = null;
    }
    if (this.idleSpin && !this.tween) {
      const off = this.cam.position.clone().sub(this.controls.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.25); this.cam.position.copy(this.controls.target).add(off);
    }
    this.controls.update();
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    this.targetMat.emissiveIntensity = 0.28 + 0.22 * pulse;
    this.halo.uniforms.uAlpha.value = 0.22 + 0.25 * pulse;
    const R = this.renderer, cv = R.domElement;
    const W = cv.clientWidth, H = cv.clientHeight;
    R.setScissorTest(false); R.setViewport(0, 0, W, H); R.clear();
    R.render(this.scene, this.cam);
    if (this.minisOn) {
      this.spin += dt * 0.45;
      const cr = cv.getBoundingClientRect();
      R.setScissorTest(true); R.autoClear = false;
      this.miniEls.forEach((el, i) => {
        const r = el.getBoundingClientRect(); if (r.width < 4) return;
        const x = r.left - cr.left, y = cr.bottom - r.bottom;
        R.setViewport(x, y, r.width, r.height); R.setScissor(x, y, r.width, r.height);
        R.setClearColor(this.miniBg, 1); R.clear(true, true, false); R.setClearColor(0x000000, 0);
        const cam = this.miniCams[i]; cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
        const base = new THREE.Vector3(...VIEWS[this.miniViews[i]]).normalize();
        base.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(this.spin + i * 1.7) * 0.6);
        cam.position.copy(this.focusCenter).addScaledVector(base, this.miniDist * 1.05);
        cam.lookAt(this.focusCenter);
        R.render(this.scene, cam);
      });
      R.setScissorTest(false); R.autoClear = true;
    }
  }
}
