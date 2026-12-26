// Aynı noktaların en fazla dört biçim arasında dolaştığı sahne (ilgi alanları, zaman çizelgesi).
import { BufferAttribute, BufferGeometry, Color, Group, Points, ShaderMaterial, Vector4 } from 'three';
import { createView, dotFragment, palette } from './view';

export type P3 = [number, number, number];
/** Nokta: a → b arasında akar (durağansa aynı); ton 0 mavi – 1 mor; boyut çarpanı. */
export type Dot = { a: P3; b: P3; tone: number; size: number };
export type Shape = (n: number) => Dot[];
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

const shuffle = <T>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const vertexShader = /* glsl */ `
  attribute vec3 aA0, aA1, aA2, aA3, aB0, aB1, aB2, aB3;
  attribute vec4 aTone, aSize;
  attribute float aRand;
  uniform vec4 uW; // biçim ağırlıkları; 1'e tamamlanmayan kısım dağınık bulut
  uniform float uTime, uPx, uDist;
  uniform vec3 uBlue, uViolet;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Noktalar aynı anda değil, birbirini izleyerek geçer
    float e = 0.7 + aRand * 1.9;
    vec4 w = pow(max(uW, 0.0), vec4(e));
    float w0 = pow(clamp(1.0 - dot(uW, vec4(1.0)), 0.0, 1.0), e);
    float sum = w0 + dot(w, vec4(1.0));
    w /= sum;
    w0 /= sum;
    float f = fract(aRand * 17.0 + uTime * (0.05 + 0.05 * fract(aRand * 91.0)));
    vec3 p = position * w0 + mix(aA0, aB0, f) * w.x + mix(aA1, aB1, f) * w.y + mix(aA2, aB2, f) * w.z + mix(aA3, aB3, f) * w.w;
    float loose = 1.0 - max(w0, max(max(w.x, w.y), max(w.z, w.w)));
    float ph = aRand * 6.2831;
    p += vec3(sin(ph * 7.0), cos(ph * 11.0), sin(ph * 13.0)) * loose * 0.55; // geçişte havalanma
    p += vec3(sin(uTime * 0.6 + ph), cos(uTime * 0.5 + ph * 3.0), 0.0) * (0.012 + 0.07 * w0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * (dot(aSize, w) + w0) / -mv.z;
    vColor = mix(uBlue, uViolet, clamp(dot(aTone, w) + 0.4 * w0, 0.0, 1.0));
    vAlpha = clamp(0.93 + (mv.z + uDist) * 0.35, 0.3, 1.0) * mix(0.95, 0.5, w0);
  }
`;

interface Options {
  still: boolean;
  count: number;
  box: [number, number];
  sway: number[];
}

export async function createMorph(canvas: HTMLCanvasElement, shapes: Shape[], { still, count: n, box, sway }: Options) {
  const forms = shapes.slice(0, 4).map((s) => shuffle(s(n)));
  const attr = (size: number, get: (i: number) => number[]) => {
    const out = new Float32Array(n * size);
    for (let i = 0; i < n; i++) out.set(get(i), i * size);
    return new BufferAttribute(out, size);
  };
  const at = (k: number) => forms[k] ?? forms[0];
  const g = new BufferGeometry();
  g.setAttribute('position', attr(3, () => [rand(-0.55, 0.55) * box[0], rand(-0.48, 0.48) * box[1], rand(-1.5, 1.2)]));
  for (let k = 0; k < 4; k++) {
    g.setAttribute(`aA${k}`, attr(3, (i) => at(k)[i].a));
    g.setAttribute(`aB${k}`, attr(3, (i) => at(k)[i].b));
  }
  g.setAttribute('aTone', attr(4, (i) => [0, 1, 2, 3].map((k) => at(k)[i].tone)));
  g.setAttribute('aSize', attr(4, (i) => [0, 1, 2, 3].map((k) => at(k)[i].size)));
  g.setAttribute('aRand', attr(1, () => [Math.random()]));

  const u = {
    uW: { value: new Vector4(0, 0, 0, 0) },
    uTime: { value: 0 },
    uPx: { value: 1 },
    uDist: { value: 1 },
    uBlue: { value: new Color() },
    uViolet: { value: new Color() },
  };
  const material = new ShaderMaterial({ uniforms: u, vertexShader, fragmentShader: dotFragment, transparent: true, depthWrite: false });
  const points = new Points(g, material);
  points.frustumCulled = false; // konumlar gölgelendiricide değişiyor
  const group = new Group();
  group.add(points);

  const target = new Vector4(0, 0, 0, 0);
  let speed = 3.2;
  let [mx, my, sx, sy] = [0, 0, 0, 0];
  const pose = () => {
    const amp = u.uW.value.toArray().reduce((s, w, k) => s + w * (sway[k] ?? 0), 0);
    group.rotation.y = Math.sin(u.uTime.value * 0.3 - 0.9) * amp + sx * 0.3;
    group.rotation.x = 0.12 + sy * 0.18;
  };

  const view = await createView(
    canvas,
    {
      fov: 32,
      box,
      step(dt) {
        u.uTime.value += dt;
        u.uW.value.lerp(target, 1 - Math.exp(-speed * dt));
        const k = 1 - Math.exp(-3.2 * dt);
        sx += (mx - sx) * k;
        sy += (my - sy) * k;
        pose();
      },
      onResize(h, dist) {
        u.uPx.value = Math.max(h * 0.034 * (dist / 5.06), devicePixelRatio * dist * 1.5);
        u.uDist.value = dist;
      },
      onTheme(light) {
        u.uBlue.value.set(palette(light).blue);
        u.uViolet.value.set(palette(light).violet);
      },
    },
    (scene) => scene.add(group),
  );
  const settle = () => {
    if (!still) return;
    u.uW.value.copy(target);
    pose();
    view.draw();
  };

  return {
    /** Biçimi seç; hareket azaltma açıkken geçişsiz. */
    show(i: number) {
      speed = 3.2;
      target.set(+(i === 0), +(i === 1), +(i === 2), +(i === 3));
      settle();
    },
    /** Kaydırmaya bağlı ara konum: 1,4 → ikinci ile üçüncü biçim arası. */
    seek(pos: number) {
      speed = 9;
      const p = still ? Math.round(pos) : pos;
      const w = [0, 1, 2, 3].map((k) => Math.max(0, 1 - Math.abs(p - k)));
      target.fromArray(w);
      settle();
    },
    run: (on: boolean) => view.run(on && !still),
    look(x: number, y: number) {
      mx = x;
      my = y;
    },
  };
}
