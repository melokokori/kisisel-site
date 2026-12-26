// Ana sayfa girişi: "doğru açı". Portrenin her pikseli, son kamera noktasından çıkan ışın
// boyunca rastgele bir derinliğe dağıtılır; başka her açıdan anlamsız bir nokta bulutu,
// yalnızca o noktadan bakınca portre görünür. Ardından portre hero'daki yerine oturur.
import {
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three';

const DIST = 4; // son kamera uzaklığı
const FOV = 40;
const PLANE_H = 2; // portrenin dünya birimiyle yüksekliği
const VISIBLE_H = 2 * DIST * Math.tan((FOV * Math.PI) / 360);

// Zaman çizelgesi (sn)
const ORBIT = 3.6;
const FLY = 4.3; // yerine uçuş başlar
const LAND = 5.4;
const END = 5.8;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aRand; // x: ışın üzerindeki derinlik çarpanı, y: rastgele
  uniform float uTime, uReveal, uAlign, uFlat, uScale, uBufferH, uSpacing, uSoft;
  uniform vec2 uOffset;
  varying vec3 vColor;

  void main() {
    vec3 eye = vec3(0.0, 0.0, ${DIST.toFixed(1)});
    float s = mix(aRand.x, 1.0, uFlat);
    vec3 p = eye + (position - eye) * s;
    float ph = aRand.y * 6.2831;
    p += vec3(sin(uTime * 0.7 + ph), cos(uTime * 0.6 + ph * 3.0), sin(uTime * 0.5 + ph * 5.0)) * 0.09 * (1.0 - uAlign);

    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.xy = gl_Position.xy * uScale + uOffset * gl_Position.w;

    float size = uSpacing * s * projectionMatrix[1][1] * 0.5 * uBufferH * uScale / max(gl_Position.w, 0.05);
    float born = smoothstep(aRand.y * 0.7, aRand.y * 0.7 + 0.3, uReveal);
    // Dağınıkken seyrek ve ince, hizalanınca boşluk bırakmayacak kadar dolgun
    gl_PointSize = min(size * mix(1.25, 1.5, uAlign), uBufferH * 0.012) * born;
    if (gl_Position.w < 0.15) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // göze çok yakın

    // Dağınıkken mavi–mor ışık, hizalanınca portrenin gerçek rengi
    float lum = dot(aColor, vec3(0.299, 0.587, 0.114));
    vec3 light = mix(vec3(0.48, 0.655, 1.0), vec3(0.61, 0.486, 1.0), aRand.y) * (0.45 + lum * 1.5);
    float fog = mix(clamp(1.35 - gl_Position.w * 0.11, 0.25, 1.0), 1.0, uAlign);
    // Büyükken portrenin alt ve yan kenarı perdeye karışır; yerine otururken netleşir
    float edge = smoothstep(-1.0, -0.45, position.y) * smoothstep(0.8, 0.55, abs(position.x));
    vec3 face = mix(vec3(0.043, 0.055, 0.09), aColor, mix(1.0, edge, uSoft));
    vColor = mix(light, face, uAlign) * fog;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(vColor, 1.0); // renkler zaten sRGB
  }
`;

async function sampleImage(url: string, cols: number, rows: number) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cols, rows);
  return ctx.getImageData(0, 0, cols, rows).data;
}

export async function playIntro(overlay: HTMLElement, target: HTMLImageElement, onDone: () => void) {
  const small = Math.min(innerWidth, innerHeight) < 600;
  const cols = small ? 208 : 320;
  const rows = (cols * 5) / 4;
  const canvas = overlay.querySelector('canvas')!;
  const backdrop = overlay.querySelector<HTMLElement>('.intro-bg')!;

  const skip = overlay.querySelector<HTMLElement>('.intro-skip')!;
  // Kaydırma çubuğu hariç gerçek alan (innerWidth çubuğu da sayar, portre kayık inerdi)
  let vw = overlay.clientWidth;
  let vh = overlay.clientHeight;

  const px = await sampleImage('/images/avatar-480.webp', cols, rows);
  const pos: number[] = [];
  const col: number[] = [];
  const rnd: number[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
      // Portrenin koyu zemini perdeyle aynı renk: o noktaları hiç üretme
      if (Math.abs(r - 11) + Math.abs(g - 14) + Math.abs(b - 23) < 7) continue;
      pos.push(((x + 0.5) / cols - 0.5) * PLANE_H * 0.8, (0.5 - (y + 0.5) / rows) * PLANE_H, 0);
      col.push(r / 255, g / 255, b / 255);
      rnd.push(0.3 + 2.1 * Math.random() ** 1.3, Math.random());
    }
  }

  const renderer = new WebGLRenderer({ canvas, alpha: true, powerPreference: 'high-performance' });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
  geometry.setAttribute('aRand', new BufferAttribute(new Float32Array(rnd), 2));
  const u = {
    uTime: { value: 0 },
    uReveal: { value: 0 },
    uAlign: { value: 0 },
    uFlat: { value: 0 },
    uScale: { value: 1 },
    uBufferH: { value: 1 },
    uSoft: { value: 1 },
    uSpacing: { value: PLANE_H / rows },
    uOffset: { value: new Vector2() },
  };
  const material = new ShaderMaterial({ uniforms: u, vertexShader, fragmentShader });
  const points = new Points(geometry, material);
  points.frustumCulled = false; // konumlar gölgelendiricide değişiyor
  const scene = new Scene();
  scene.add(points);
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 60);

  const resize = () => {
    vw = overlay.clientWidth;
    vh = overlay.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    u.uBufferH.value = renderer.domElement.height;
  };
  resize();
  addEventListener('resize', resize);

  // Fare/parmak: bulutun içinde bakışı hafifçe kaydırır
  let [mx, my, sx, sy] = [0, 0, 0, 0];
  const onMove = (e: PointerEvent) => {
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
  };
  addEventListener('pointermove', onMove, { passive: true });

  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    renderer.setAnimationLoop(null);
    removeEventListener('resize', resize);
    removeEventListener('pointermove', onMove);
    onDone();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  canvas.addEventListener('webglcontextlost', finish);

  await renderer.compileAsync(scene, camera);
  if (over) return finish;

  let t = 0;
  let last = 0;
  let frames = 0;
  let slow = 0;
  renderer.setAnimationLoop((now) => {
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    t += Math.min(dt, 0.05); // takılan kare sahneyi atlatmasın
    // Zayıf cihaz: ilk karelerin çoğu çok yavaşsa girişi uzatma
    if (++frames <= 24 && dt > 0.07) slow++;
    if (slow > 12) return finish();
    if (import.meta.env.DEV) t = (window as { __introT?: number }).__introT ?? t;

    const orbit = 1 - (1 - span(t, 0, ORBIT)) ** 2.6;
    const fly = inOut(span(t, FLY, LAND));
    const away = 1 - orbit;
    sx = mix(sx, mx, 0.06);
    sy = mix(sy, my, 0.06);

    const angle = -2.5 * away + sx * 0.09 * (1 - fly);
    const tilt = 0.55 * Math.sin(away * Math.PI) + sy * 0.06 * (1 - fly);
    const radius = mix(DIST, 1.5, away);
    camera.position.set(
      Math.sin(angle) * Math.cos(tilt) * radius,
      Math.sin(tilt) * radius,
      Math.cos(angle) * Math.cos(tilt) * radius,
    );
    camera.lookAt(0, 0, 0);

    u.uTime.value = t;
    u.uReveal.value = span(t, 0, 1.1);
    u.uAlign.value = inOut(span(t, ORBIT * 0.55, ORBIT * 0.97));
    u.uFlat.value = inOut(span(t, ORBIT, LAND - 0.2));

    u.uSoft.value = 1 - fly;

    // Ekranın ortasındaki büyük portreden hero'daki gerçek görselin yerine
    const r = target.getBoundingClientRect();
    const startH = Math.min(vh * 0.8, vw * 1.1);
    u.uScale.value = mix(startH, r.height, fly) / ((vh * PLANE_H) / VISIBLE_H);
    u.uOffset.value.set(
      mix(0, ((r.left + r.width / 2) / vw) * 2 - 1, fly),
      mix(0, 1 - ((r.top + r.height / 2) / vh) * 2, fly),
    );
    backdrop.style.opacity = String(1 - span(t, LAND - 0.55, LAND));
    skip.style.opacity = String(1 - span(t, FLY, FLY + 0.3));
    canvas.style.opacity = String(1 - span(t, LAND, END));

    renderer.render(scene, camera);
    if (t >= END) finish();
  });
  return finish;
}
