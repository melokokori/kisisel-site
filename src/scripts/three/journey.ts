// Hakkımda zaman çizelgesinin biçimleri (cv.ts → `shape`).
import { Euler, Vector3 } from 'three';
import { createMorph, rand, type Dot, type P3, type Shape } from './morph';

const still = (a: P3, tone: number, size = 0.85): Dot => ({ a, b: a, tone, size });
const tilt = (dots: Dot[], x: number, y = 0): Dot[] => {
  const e = new Euler(x, y, 0);
  return dots.map((d) => {
    const a = new Vector3(...d.a).applyEuler(e).toArray() as P3;
    return { ...d, a, b: a };
  });
};

/** Katmanlı yapay sinir ağı; bağlantılarda soldan sağa veri akar. */
const neural: Shape = (n) => {
  const layers = [3, 5, 5, 2].map((c, l) =>
    Array.from({ length: c }, (_, i): P3 => [-1.05 + l * 0.7, (i - (c - 1) / 2) * 0.44, Math.sin(i * 2.1 + l) * 0.22]),
  );
  const nodes = layers.flat();
  const edges = layers.slice(1).flatMap((to, l) => layers[l].flatMap((a) => to.map((b): [P3, P3] => [a, b])));
  return Array.from({ length: n }, (_, i) => {
    if (i % 5 < 2) {
      const k = Math.floor(Math.random() * nodes.length);
      const v = new Vector3().randomDirection().multiplyScalar(0.1);
      const p = nodes[k];
      return still([p[0] + v.x, p[1] + v.y, p[2] + v.z], (p[0] + 1.05) / 2.1);
    }
    const [a, b] = edges[Math.floor(Math.random() * edges.length)];
    const big = Math.random() < 0.05;
    return { a, b, tone: big ? 1 : 0.4, size: big ? 1.9 : 0.5 };
  });
};

/** Veri yüzeyi: tepeleri ve çukurları olan bir arazi. */
const surface: Shape = (n) => {
  const side = Math.floor(Math.sqrt(n));
  return tilt(
    Array.from({ length: n }, (_, i) => {
      const grid = i < side * side;
      const x = grid ? ((i % side) / (side - 1)) * 2.3 - 1.15 : rand(-1.15, 1.15);
      const z = grid ? (Math.floor(i / side) / (side - 1)) * 2.3 - 1.15 : rand(-1.15, 1.15);
      const y = 0.75 * Math.exp(-((x - 0.45) ** 2 + (z + 0.3) ** 2) * 3.2) - 0.55 * Math.exp(-((x + 0.5) ** 2 + (z - 0.35) ** 2) * 3.5) + 0.07 * Math.sin(x * 5) * Math.cos(z * 4);
      return still([x, y, z], Math.min(1, Math.max(0, 0.4 + y)), 0.8);
    }),
    0.55,
    0.5,
  );
};

/** Asma kilit: iki yüzlü gövde, anahtar deliği ve halka. */
const lock: Shape = (n) =>
  Array.from({ length: n }, (_, i) => {
    if (i % 10 < 3) {
      // Halka: iki düz bacak ve yarım çember
      const t = Math.random() * (Math.PI + 1.2);
      const phi = rand(0, Math.PI * 2);
      const r = 0.42 + Math.cos(phi) * 0.075;
      const z = Math.sin(phi) * 0.075;
      if (t < Math.PI) return still([Math.cos(t) * r, 0.45 + Math.sin(t) * r, z], 0);
      const side = t - Math.PI < 0.6 ? -1 : 1;
      return still([side * r, 0.45 - ((t - Math.PI) % 0.6) * 0.65, z], 0);
    }
    const [w, h, d] = [0.72, 0.52, 0.22];
    for (;;) {
      if (i % 10 < 5) {
        // Kenarlar
        const s = rand(0, 4 * (w + h));
        const z = rand(-d, d);
        if (s < 2 * w) return still([s - w, h - 0.5, z], 0.8);
        if (s < 4 * w) return still([s - 3 * w, -h - 0.5, z], 0.8);
        const q = s - 4 * w;
        return still([q < 2 * h ? -w : w, (q % (2 * h)) - h - 0.5, z], 0.8);
      }
      const [x, y] = [rand(-w, w), rand(-h, h)];
      const hole = Math.hypot(x, y - 0.1) < 0.15 || (Math.abs(x) < 0.06 && y < 0.1 && y > -0.25);
      if (!hole) return still([x, y - 0.5, i % 2 ? d : -d], 0.75, 0.75);
    }
  });

/** Mezuniyet kepi: kare tabla, altındaki başlık ve püskül. */
const cap: Shape = (n) =>
  tilt(
    Array.from({ length: n }, (_, i) => {
      const k = i % 20;
      if (k < 11) {
        const edge = k < 3;
        const a = rand(-0.86, 0.86);
        const b = edge ? (Math.random() < 0.5 ? -0.86 : 0.86) : rand(-0.86, 0.86);
        const [x, z] = Math.random() < 0.5 ? [a, b] : [b, a];
        return still([(x - z) * 0.74, 0.32, (x + z) * 0.74], edge ? 0 : 0.2);
      }
      if (k < 18) {
        const t = rand(0, Math.PI * 2);
        const h = Math.random();
        return still([Math.cos(t) * (0.58 + h * 0.05), 0.24 - h * 0.5, Math.sin(t) * (0.58 + h * 0.05)], 0.75);
      }
      // Püskül: ortadan köşeye, oradan aşağı
      const t = Math.random();
      if (t < 0.4) return still([(t / 0.4) * 1.05, 0.35, 0.18 * (t / 0.4)], 1, 1);
      const s = (t - 0.4) / 0.6;
      const w = s > 0.65 ? 0.05 : 0.01;
      return still([1.05 + rand(-w, w), 0.35 - s * 0.85, 0.18 + rand(-w, w)], 1, 1);
    }),
    0.45,
  );

const shapes: Record<string, Shape> = { neural, surface, lock, cap };

export const createJourney = (canvas: HTMLCanvasElement, names: string[], reduce: boolean) =>
  createMorph(
    canvas,
    names.map((s) => shapes[s] ?? surface),
    { still: reduce, count: canvas.clientWidth < 260 ? 4000 : 6000, box: [3.2, 2.7], sway: [0.5, 0.45, 0.6, 0.5] },
  );
