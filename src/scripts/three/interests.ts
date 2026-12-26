// İlgi alanları sahnesinin biçimleri: 0 veri kümeleri · 1 web sayfası · 2 veri akan ağ
// (sıra research.interests ile aynı).
import { Vector3 } from 'three';
import { createMorph, gauss, rand, type Dot, type P3 } from './morph';

function clusters(n: number): Dot[] {
  const c: [P3, number, number][] = [
    [[-1.15, 0.6, 0.2], 0.27, 0],
    [[0.95, 0.75, -0.4], 0.24, 1],
    [[0.1, -0.15, 0.6], 0.2, 0.45],
    [[-0.85, -0.85, -0.3], 0.22, 0.8],
    [[1.2, -0.7, 0.25], 0.28, 0.15],
  ];
  return Array.from({ length: n }, (_, i) => {
    const [m, s, tone] = c[i % c.length];
    const a: P3 = [m[0] + gauss() * s, m[1] + gauss() * s, m[2] + gauss() * s];
    return { a, b: a, tone, size: rand(0.7, 1.3) };
  });
}

function webPage(n: number): Dot[] {
  // [x, y, genişlik, yükseklik, z, ton, yoğunluk]; öğeler zeminden farklı yükseklikte durur
  const rects: number[][] = [
    [-1.5, 0.98, 0.34, 0.09, 0.12, 0, 2.2], // logo
    [0.62, 0.99, 0.24, 0.05, 0.12, 0.3, 2],
    [0.95, 0.99, 0.24, 0.05, 0.12, 0.3, 2],
    [1.28, 0.99, 0.24, 0.05, 0.12, 0.3, 2],
    [-1.5, 0.52, 1.35, 0.17, 0.26, 0, 2.4], // başlık
    [-1.5, 0.3, 1.0, 0.17, 0.26, 0, 2.4],
    [-1.5, 0.1, 1.2, 0.05, 0.2, 0.35, 1.8], // metin
    [-1.5, -0.01, 0.95, 0.05, 0.2, 0.35, 1.8],
    [-1.5, -0.24, 0.46, 0.15, 0.36, 1, 2.8], // düğme
    [0.3, -0.24, 1.22, 0.94, 0.2, 0.75, 1], // görsel
    [-1.5, -1.05, 0.92, 0.58, 0.14, 0.2, 0.9], // kartlar
    [-0.45, -1.05, 0.92, 0.58, 0.14, 0.5, 0.9],
    [0.6, -1.05, 0.92, 0.58, 0.14, 0.8, 0.9],
  ];
  const weights = rects.map((r) => r[2] * r[3] * r[6]);
  const total = weights.reduce((x, y) => x + y, 0);
  const frame = Math.round(n * 0.14);
  const out: Dot[] = [];
  const add = (x: number, y: number, z: number, tone: number, size: number) => {
    const a: P3 = [x, y, z];
    out.push({ a, b: a, tone, size });
  };
  // Pencere çerçevesi ve üst çubuk çizgisi
  const [L, R, T, B] = [-1.7, 1.7, 1.22, -1.2];
  for (let i = 0; i < frame; i++) {
    const u = Math.random();
    const side = Math.random() * (3 * (R - L) + 2 * (T - B));
    if (side < R - L) add(rand(L, R), T, 0, 0.3, 0.8);
    else if (side < 2 * (R - L)) add(rand(L, R), B, 0, 0.3, 0.8);
    else if (side < 3 * (R - L)) add(rand(L, R), 0.86, 0, 0.3, 0.7);
    else add(u < 0.5 ? L : R, rand(B, T), 0, 0.3, 0.8);
  }
  rects.forEach(([x, y, w, h, z, tone], i) => {
    const k = Math.round(((n - frame) * weights[i]) / total);
    for (let j = 0; j < k; j++) add(x + Math.random() * w, y + Math.random() * h, z, tone, 0.85);
  });
  while (out.length < n) add(rand(0.3, 1.52), rand(-0.24, 0.7), 0.2, 0.75, 0.85);
  return out.slice(0, n);
}

function network(n: number): Dot[] {
  const nodes: P3[] = [];
  while (nodes.length < 20) {
    const p: P3 = [rand(-1.6, 1.6), rand(-1.1, 1.1), rand(-0.8, 0.8)];
    const d = Math.min(...nodes.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
    if (nodes.length === 0 || d > 0.52) nodes.push(p);
  }
  // Her düğüm en yakın iki komşusuna ve kendinden önceki en yakın düğüme bağlanır
  // (ikincisi ağın tek parça kalmasını sağlar)
  const edges = new Map<string, [P3, P3]>();
  nodes.forEach((p, i) => {
    const near = nodes
      .map((q, j) => ({ j, d: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }))
      .filter((o) => o.j !== i)
      .sort((x, y) => x.d - y.d);
    const links = near.slice(0, 2);
    const earlier = near.find((o) => o.j < i);
    if (earlier) links.push(earlier);
    links.forEach(({ j }) => {
      const key = [i, j].sort((x, y) => x - y).join('-');
      if (!edges.has(key)) edges.set(key, [p, nodes[j]]);
    });
  });
  const list = [...edges.values()];
  return Array.from({ length: n }, (_, i) => {
    if (i % 5 < 2) {
      const k = Math.floor(Math.random() * nodes.length);
      const v = new Vector3().randomDirection().multiplyScalar(k % 5 === 0 ? 0.15 : 0.085);
      const a: P3 = [nodes[k][0] + v.x, nodes[k][1] + v.y, nodes[k][2] + v.z];
      return { a, b: a, tone: k % 5 === 0 ? 1 : 0, size: 0.9 };
    }
    const [a, b] = list[Math.floor(Math.random() * list.length)];
    const packet = Math.random() < 0.06; // hatlarda seçilen iri veri paketleri
    return { a, b, tone: packet ? 0.9 : 0.25, size: packet ? 2.3 : 0.6 };
  });
}

export const createInterests = (canvas: HTMLCanvasElement, still: boolean) =>
  createMorph(canvas, [clusters, webPage, network], {
    still,
    count: canvas.clientWidth < 480 ? 5000 : 9000,
    box: [4, 2.9],
    sway: [0.55, 0.3, 0.45],
  });
