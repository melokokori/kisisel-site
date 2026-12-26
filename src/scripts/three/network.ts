// Tarayıcıda eğitilen küçük çok katmanlı algılayıcı: 2 → 16 → 16 → 1, tanh + sigmoid,
// ikili çapraz entropi, Adam. Kütüphanesiz; three.js'ten bağımsız.
const H = 16;
const SIZES = [2, H, H, 1];

export type Sample = { x: number; y: number; label: 0 | 1 };

export class Network {
  steps = 0;
  loss = 1;
  accuracy = 0;
  private w: Float32Array[] = [];
  private g: Float32Array[] = [];
  private m: Float32Array[] = [];
  private v: Float32Array[] = [];
  private a = SIZES.map((s) => new Float32Array(s));
  private d = SIZES.map((s) => new Float32Array(s));

  constructor() {
    for (let l = 0; l < SIZES.length - 1; l++) {
      const [i, o] = [SIZES[l], SIZES[l + 1]];
      // Her çıkış nöronu için i ağırlık + 1 eğilim; Xavier başlangıcı
      const scale = Math.sqrt(6 / (i + o)) * (l === 0 ? 1.6 : 1);
      this.w.push(new Float32Array(o * (i + 1)).map(() => (Math.random() * 2 - 1) * scale));
      for (const s of [this.g, this.m, this.v]) s.push(new Float32Array(o * (i + 1)));
    }
  }

  /** Mavi (1) olma olasılığı. */
  predict(x: number, y: number) {
    this.a[0][0] = x;
    this.a[0][1] = y;
    for (let l = 0; l < this.w.length; l++) {
      const [inp, out, w, n] = [this.a[l], this.a[l + 1], this.w[l], SIZES[l]];
      const lastLayer = l === this.w.length - 1;
      for (let o = 0, k = 0; o < out.length; o++) {
        let s = 0;
        for (let i = 0; i < n; i++) s += w[k++] * inp[i];
        s += w[k++];
        out[o] = lastLayer ? 1 / (1 + Math.exp(-s)) : Math.tanh(s);
      }
    }
    return this.a[this.a.length - 1][0];
  }

  /** Tüm noktalarla bir eğitim adımı. */
  train(data: Sample[], lr = 0.012) {
    if (!data.length) return;
    this.g.forEach((g) => g.fill(0));
    let [loss, hit] = [0, 0];
    for (const s of data) {
      const p = this.predict(s.x, s.y);
      loss -= Math.log(Math.max(1e-7, s.label ? p : 1 - p));
      if (p > 0.5 === (s.label === 1)) hit++;
      this.d[this.d.length - 1][0] = p - s.label;
      for (let l = this.w.length - 1; l >= 0; l--) {
        const [inp, din, dout, w, g, n] = [this.a[l], this.d[l], this.d[l + 1], this.w[l], this.g[l], SIZES[l]];
        din.fill(0);
        for (let o = 0, k = 0; o < dout.length; o++) {
          for (let i = 0; i < n; i++, k++) {
            g[k] += dout[o] * inp[i];
            din[i] += dout[o] * w[k];
          }
          g[k++] += dout[o];
        }
        if (l > 0) for (let i = 0; i < n; i++) din[i] *= 1 - inp[i] * inp[i];
      }
    }
    this.steps++;
    const c1 = 1 - 0.9 ** this.steps;
    const c2 = 1 - 0.999 ** this.steps;
    this.w.forEach((w, l) => {
      const [g, m, v] = [this.g[l], this.m[l], this.v[l]];
      for (let k = 0; k < w.length; k++) {
        const gr = g[k] / data.length + 1e-4 * w[k]; // küçük ağırlık cezası: yüzey pürüzsüz kalsın
        m[k] = 0.9 * m[k] + 0.1 * gr;
        v[k] = 0.999 * v[k] + 0.001 * gr * gr;
        w[k] -= (lr * (m[k] / c1)) / (Math.sqrt(v[k] / c2) + 1e-8);
      }
    });
    this.loss = loss / data.length;
    this.accuracy = hit / data.length;
  }
}

const jitter = (s: number) => (Math.random() + Math.random() - 1) * s;
export const datasets: Record<string, () => Sample[]> = {
  rings: () =>
    Array.from({ length: 200 }, (_, i) => {
      const label = (i % 2) as 0 | 1;
      const t = Math.random() * Math.PI * 2;
      const r = label ? Math.sqrt(Math.random()) * 0.36 : 0.72 + jitter(0.14);
      return { x: Math.cos(t) * r, y: Math.sin(t) * r, label };
    }),
  spiral: () =>
    Array.from({ length: 240 }, (_, i) => {
      const label = (i % 2) as 0 | 1;
      const k = i / 240;
      const t = k * Math.PI * 2.6 + label * Math.PI;
      const r = 0.1 + k * 0.82;
      return { x: Math.cos(t) * r + jitter(0.04), y: Math.sin(t) * r + jitter(0.04), label };
    }),
  corners: () =>
    Array.from({ length: 200 }, (_, i) => {
      const [sx, sy] = [i % 2 ? 1 : -1, i % 4 < 2 ? 1 : -1];
      return { x: sx * (0.14 + Math.random() * 0.72), y: sy * (0.14 + Math.random() * 0.72), label: sx === sy ? 1 : 0 };
    }),
};
