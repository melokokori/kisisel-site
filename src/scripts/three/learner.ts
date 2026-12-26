// Canlı öğrenme sahnesi: ağın tahmini noktalı bir yüzeydir (yüksek = mavi, alçak = turuncu);
// mavi örnekler tavanda, turuncular tabanda durur, yüzey onlara doğru şekillenir.
import { BufferAttribute, BufferGeometry, Color, Group, Points, Raycaster, ShaderMaterial, Plane, Vector2, Vector3 } from 'three';
import { createView, dotFragment, palette } from './view';
import { Network, datasets, type Sample } from './network';

const GRID = 60;
const S = 1.25; // veri birimi → sahne birimi
const HEIGHT = 0.95;
const MAX = 600;
const RATE = 40; // saniyedeki eğitim adımı: şekillenmesi gözle izlensin
const STOP = 1500;
const EDGE = 1600; // sınır çizgisinin en fazla nokta sayısı

const vertexShader = /* glsl */ `
  attribute float aP, aSize;
  uniform float uPx;
  uniform vec3 uBlue, uOrange, uLine;
  uniform float uSurface;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // aP < 0: sınır çizgisi
    vColor = aP < 0.0 ? uLine : mix(uOrange, uBlue, smoothstep(0.3, 0.7, aP));
    vAlpha = mix(1.0, 0.8, uSurface);
    gl_PointSize = uPx * aSize / -mv.z;
  }
`;

export interface Stats {
  steps: number;
  accuracy: number;
  loss: number;
  count: number;
}

export async function createLearner(canvas: HTMLCanvasElement, still: boolean, onStats: (s: Stats) => void) {
  let data: Sample[] = [];
  let net = new Network();
  let until = STOP;

  const shared = { uPx: { value: 1 }, uBlue: { value: new Color() }, uOrange: { value: new Color() }, uLine: { value: new Color() } };
  const cloud = (n: number, size: number, surface: boolean) => {
    const g = new BufferGeometry();
    const pos = new BufferAttribute(new Float32Array(n * 3), 3);
    const p = new BufferAttribute(new Float32Array(n).fill(0.5), 1);
    g.setAttribute('position', pos);
    g.setAttribute('aP', p);
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(n).fill(size), 1));
    const material = new ShaderMaterial({
      uniforms: { ...shared, uSurface: { value: surface ? 1 : 0 } },
      vertexShader,
      fragmentShader: dotFragment,
      transparent: true,
      depthWrite: false,
    });
    const points = new Points(g, material);
    points.frustumCulled = false;
    return { g, pos, p, points };
  };
  const surface = cloud(GRID * GRID, 0.85, true);
  const edge = cloud(EDGE, 1.05, false);
  edge.p.array.fill(-1);
  const grid = new Float32Array(GRID * GRID);
  const samples = cloud(MAX, 1.7, false);
  const group = new Group();
  group.add(surface.points, edge.points, samples.points);

  const paintSurface = () => {
    for (let i = 0; i < GRID * GRID; i++) {
      const x = ((i % GRID) / (GRID - 1)) * 2 - 1;
      const y = (Math.floor(i / GRID) / (GRID - 1)) * 2 - 1;
      const p = data.length ? net.predict(x, y) : 0.5;
      surface.pos.setXYZ(i, x * S, (p - 0.5) * HEIGHT, y * S);
      surface.p.setX(i, p);
      grid[i] = p - 0.5;
    }
    // Kararsızlık sınırı: tahminin 0,5'i kestiği ızgara kenarları
    let k = 0;
    const cross = (i: number, j: number, dx: number, dy: number) => {
      if (k >= EDGE || grid[i] * grid[j] >= 0) return;
      const t = grid[i] / (grid[i] - grid[j]);
      const at = (c: number, d: number) => (((c + d * t) / (GRID - 1)) * 2 - 1) * S;
      edge.pos.setXYZ(k++, at(i % GRID, dx), 0, at(Math.floor(i / GRID), dy));
    };
    for (let i = 0; i < GRID * GRID && data.length; i++) {
      if (i % GRID < GRID - 1) cross(i, i + 1, 1, 0);
      if (i < GRID * (GRID - 1)) cross(i, i + GRID, 0, 1);
    }
    edge.pos.needsUpdate = true;
    edge.g.setDrawRange(0, k);
    surface.pos.needsUpdate = surface.p.needsUpdate = true;
  };
  const paintSamples = () => {
    data.forEach((s, i) => {
      samples.pos.setXYZ(i, s.x * S, (s.label - 0.5) * (HEIGHT + 0.12), s.y * S);
      samples.p.setX(i, s.label);
    });
    samples.pos.needsUpdate = samples.p.needsUpdate = true;
    samples.g.setDrawRange(0, data.length);
  };

  let yaw = 0.6;
  let pitch = 0.62;
  let idle = 0;
  let owed = 0;
  let sinceStats = 0;
  const pose = () => {
    view.camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(view.dist);
    view.camera.lookAt(0, 0, 0);
    view.camera.updateMatrixWorld();
  };
  const stats = () => onStats({ steps: net.steps, accuracy: net.accuracy, loss: net.loss, count: data.length });

  const view = await createView(
    canvas,
    {
      fov: 32,
      box: [4.2, 3.6],
      step(dt) {
        idle += dt;
        if (idle > 2.5) yaw += dt * 0.12;
        if (data.length && net.steps < until) {
          owed = Math.min(owed + dt * RATE, 12);
          const t0 = performance.now();
          // Yavaş cihazda kare başına en fazla ~6 ms eğitim
          while (owed >= 1 && performance.now() - t0 < 6) {
            net.train(data);
            owed--;
          }
          paintSurface();
          sinceStats += dt;
          if (sinceStats > 0.15 || net.steps >= until) {
            sinceStats = 0;
            stats();
          }
        }
        pose();
      },
      onResize(h, dist) {
        shared.uPx.value = Math.max((h * 0.021 * dist) / 4.7, devicePixelRatio * 2.4 * dist);
      },
      onTheme(light) {
        const c = palette(light);
        shared.uBlue.value.set(c.blue);
        shared.uOrange.value.set(c.orange);
        shared.uLine.value.set(light ? '#0f1424' : '#ffffff');
      },
    },
    (scene) => scene.add(group),
  );

  /** Hareket azaltma: öğrenmeyi canlandırmadan sonucu göster. */
  const refresh = () => {
    paintSamples();
    if (still) {
      for (let i = 0; i < 1200 && data.length; i++) net.train(data);
      paintSurface();
      pose();
      view.draw();
    } else if (!data.length) paintSurface();
    stats();
  };
  const load = (name: string) => {
    data = datasets[name]?.() ?? [];
    net = new Network();
    until = STOP;
    refresh();
  };

  // Tıklama nokta ekler, sürükleme döndürür
  let label: 0 | 1 = 1;
  let drag: { x: number; y: number; moved: boolean } | null = null;
  const ray = new Raycaster();
  const floor = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, moved: false };
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag = { x: e.clientX, y: e.clientY, moved: true };
    yaw -= dx * 0.008;
    if (e.pointerType === 'mouse') pitch = Math.min(1.45, Math.max(0.15, pitch + dy * 0.006));
    idle = 0;
    if (still) {
      pose();
      view.draw();
    }
  });
  addEventListener('pointercancel', () => (drag = null));
  addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    if (!d || d.moved || e.target !== canvas) return;
    idle = 0;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), view.camera);
    if (!ray.ray.intersectPlane(floor, hit)) return;
    const [x, y] = [hit.x / S, hit.z / S];
    if (Math.max(Math.abs(x), Math.abs(y)) > 1.05) return;
    // Her tıklama küçük bir küme bırakır; tek nokta ağın kararını pek değiştirmez
    for (let i = 0; i < 8 && data.length < MAX; i++) {
      const c = (v: number) => Math.min(1, Math.max(-1, v + (Math.random() - 0.5) * 0.14));
      data.push({ x: c(x), y: c(y), label });
    }
    until = net.steps + STOP;
    refresh();
  });

  return {
    load,
    pick(l: 0 | 1) {
      label = l;
    },
    run: (on: boolean) => view.run(on && !still),
  };
}
