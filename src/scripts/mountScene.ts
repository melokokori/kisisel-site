// three.js sahnelerinin ortak yaşam döngüsü: sahne ancak ekrana gelince (ve giriş animasyonu
// bittikten sonra) indirilir, yalnızca ekrandayken çalışır. Kurulamazsa kökte `data-plain`
// kalır; bileşen sahnesiz düzenini buna göre çizer. three.js'i kendisi içe aktarmaz.
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mountScene<T extends { run(on: boolean): void }>(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  create: () => Promise<T>,
  onReady?: (scene: T) => void,
) {
  const html = document.documentElement;
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saveData || !window.WebGL2RenderingContext) {
    root.dataset.plain = '';
    return;
  }
  let scene: T | undefined;
  let visible = false;
  let loading = false;
  const update = async () => {
    const playable = visible && !document.hidden && !html.dataset.intro;
    scene?.run(playable);
    if (!playable || scene || loading) return;
    loading = true;
    try {
      scene = await create();
      canvas.style.opacity = '1';
      onReady?.(scene);
      update();
    } catch (e) {
      console.warn('3B sahne kurulamadı', e);
      root.dataset.plain = '';
    }
  };
  new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting;
      update();
    },
    { threshold: 0.1 },
  ).observe(root);
  document.addEventListener('visibilitychange', update);
  new MutationObserver(update).observe(html, { attributeFilter: ['data-intro'] });
}
