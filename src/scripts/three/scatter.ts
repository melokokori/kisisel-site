// 404: yazı biçimindeki noktalar; imleç savurur, tıklama patlatır, yay kuvveti geri toplar.
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { createView, dotFragment, palette } from './view';

const W = 4.4;
const H = 1.9;

async function sampleText(text: string, n: number) {
  const c = document.createElement('canvas');
  c.width = 880;
  c.height = 380;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const font = '700 400px "Geist Variable", sans-serif';
  await document.fonts.load(font, text).catch(() => {});
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  ctx.fillText(text, c.width / 2, c.height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, c.width * 0.94);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; ) {
    const x = Math.random() * c.width;
    const y = Math.random() * c.height;
    if (data[(Math.floor(y) * c.width + Math.floor(x)) * 4 + 3] < 128) continue;
    out.set([(x / c.width - 0.5) * W, (0.5 - y / c.height) * H, (Math.random() - 0.5) * 0.3], i * 3);
    i++;
  }
  return out;
}

export async function createScatter(canvas: HTMLCanvasElement, text: string, still: boolean) {
  const n = canvas.clientWidth < 480 ? 5000 : 9000;
  const home = await sampleText(text, n);
  const pos = still ? home.slice() : new Float32Array(n * 3).map((_, i) => (Math.random() - 0.5) * [8, 5, 4][i % 3]);
  const vel = new Float32Array(n * 3);
  const tone = new Float32Array(n).map((_, i) => Math.min(1, Math.max(0, home[i * 3] / W + 0.5 + (Math.random() - 0.5) * 0.3)));
  const g = new BufferGeometry();
  const posAttr = new BufferAttribute(pos, 3);
  g.setAttribute('position', posAttr);
  g.setAttribute('aTone', new BufferAttribute(tone, 1));
  const u = { uPx: { value: 1 }, uBlue: { value: new Color() }, uViolet: { value: new Color() } };
  const material = new ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `
      attribute float aTone;
      uniform float uPx;
      uniform vec3 uBlue, uViolet;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPx / -mv.z;
        vColor = mix(uBlue, uViolet, aTone);
        vAlpha = 0.9;
      }
    `,
    fragmentShader: dotFragment,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(g, material);
  points.frustumCulled = false;

  const ray = new Vector3();
  const cursor = { x: 0, y: 0, px: 0, py: 0, on: false };
  const view = await createView(
    canvas,
    {
      fov: 32,
      box: [W + 0.3, H + 0.3],
      step(dt) {
        // İmlecin hızıyla orantılı itme: yavaş geçiş dalgalandırır, hızlı geçiş savurur
        const [vx, vy] = dt ? [(cursor.x - cursor.px) / dt, (cursor.y - cursor.py) / dt] : [0, 0];
        cursor.px = cursor.x;
        cursor.py = cursor.y;
        const force = cursor.on ? Math.min(Math.hypot(vx, vy), 14) + 1.5 : 0;
        const damp = Math.exp(-3.4 * dt);
        for (let i = 0; i < pos.length; i += 3) {
          const dx = pos[i] - cursor.x;
          const dy = pos[i + 1] - cursor.y;
          const d2 = dx * dx + dy * dy;
          if (force && d2 < 0.2) {
            const push = ((1 - d2 / 0.2) * force * 9 * dt) / (Math.sqrt(d2) + 0.05);
            vel[i] += dx * push + vx * 0.6 * dt;
            vel[i + 1] += dy * push + vy * 0.6 * dt;
            vel[i + 2] += (tone[i / 3] - 0.5) * push * 0.4;
          }
          for (let k = i; k < i + 3; k++) {
            vel[k] = (vel[k] + (home[k] - pos[k]) * 9 * dt) * damp;
            pos[k] += vel[k] * dt;
          }
        }
        posAttr.needsUpdate = true;
      },
      onResize(h, dist) {
        u.uPx.value = Math.max(h * 0.0125 * dist, devicePixelRatio * 2 * dist);
      },
      onTheme(light) {
        u.uBlue.value.set(palette(light).blue);
        u.uViolet.value.set(palette(light).violet);
      },
    },
    (scene) => scene.add(points),
  );
  const locate = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, 0.5).unproject(view.camera);
    ray.sub(view.camera.position);
    const k = -view.camera.position.z / ray.z;
    return [ray.x * k, ray.y * k];
  };
  if (!still) {
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const [x, y] = locate(e);
      if (!cursor.on) [cursor.px, cursor.py] = [x, y];
      Object.assign(cursor, { x, y, on: true });
    });
    canvas.addEventListener('pointerleave', () => (cursor.on = false));
    canvas.addEventListener('click', (e) => {
      const [x, y] = locate(e as PointerEvent);
      for (let i = 0; i < pos.length; i += 3) {
        const [dx, dy] = [pos[i] - x, pos[i + 1] - y];
        const d = Math.hypot(dx, dy) + 0.15;
        const blast = (3.2 + Math.random() * 3) / (0.4 + d);
        vel[i] += (dx / d) * blast;
        vel[i + 1] += (dy / d) * blast;
        vel[i + 2] += (Math.random() - 0.5) * blast;
      }
    });
  }
  return { run: (on: boolean) => view.run(on && !still) };
}
