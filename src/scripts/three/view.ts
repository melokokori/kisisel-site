// Sahnelerin ortak kurulumu: çizici, kamera, boyut, tema ve döngü.
import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

interface Options {
  fov: number;
  /** Ekrana sığması gereken alan (dünya birimi): genişlik, yükseklik. */
  box: [number, number];
  /** Her kare; dt saniye. */
  step: (dt: number) => void;
  /** Boyut değişince; h: çizim yüzeyinin piksel yüksekliği, dist: kamera uzaklığı. */
  onResize?: (h: number, dist: number) => void;
  onTheme?: (light: boolean) => void;
}

export async function createView(canvas: HTMLCanvasElement, { fov, box, step, onResize, onTheme }: Options, fill: (scene: Scene) => void) {
  const renderer = new WebGLRenderer({ canvas, alpha: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(fov, 1, 0.1, 60);
  let running = false;
  let last = 0;
  const draw = () => renderer.render(scene, camera);
  const view = { renderer, scene, camera, draw, dist: 1, run };

  const theme = () => {
    onTheme?.(document.documentElement.dataset.theme === 'light');
    if (!running) draw();
  };
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    view.dist = Math.max(box[1], box[0] / camera.aspect) / (2 * Math.tan((fov * Math.PI) / 360));
    camera.position.setLength(view.dist);
    camera.updateProjectionMatrix();
    onResize?.(renderer.domElement.height, view.dist);
    if (!running) draw();
  };
  function run(on: boolean) {
    if (on === running) return;
    running = on;
    last = 0;
    renderer.setAnimationLoop(
      on
        ? (now) => {
            const dt = Math.min(last ? (now - last) / 1000 : 0, 0.05);
            last = now;
            step(dt);
            draw();
          }
        : null,
    );
  }

  camera.position.set(0, 0, 1);
  fill(scene);
  resize();
  theme();
  await renderer.compileAsync(scene, camera);
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return view;
}

/** Yumuşak kenarlı yuvarlak nokta; vColor ve vAlpha köşe gölgelendiriciden gelir. */
export const dotFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = vAlpha * (1.0 - smoothstep(0.32, 0.5, length(gl_PointCoord - 0.5)));
    if (a < 0.02) discard;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }
`;
export const palette = (light: boolean) => ({
  blue: light ? '#2f5bd3' : '#7aa7ff',
  violet: light ? '#7b3ff0' : '#b79bff',
  orange: light ? '#c2540a' : '#ffac66',
});
