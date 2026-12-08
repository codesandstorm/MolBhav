/**
 * How it works: one sticky phone beside four numbered steps. The phone's screens sit in a
 * vertical strip; the step crossing the middle of the viewport slides its screen into view
 * (transform only). The strip is decorative (aria-hidden): each step also carries its own
 * screen with real alt text, shown instead of the sticky phone on narrow screens, without
 * JavaScript and under reduced motion (CSS decides which one shows).
 */
export const startHow = (root: HTMLElement) => {
  const strip = root.querySelector<HTMLElement>('[data-how-strip]');
  const steps = [...root.querySelectorAll<HTMLElement>('[data-step]')];
  if (!strip || steps.length === 0) return () => {};
  const show = (i: number) => {
    strip.style.transform = `translate3d(0, ${(-100 * i) / steps.length}%, 0)`;
    steps.forEach((s, j) => s.classList.toggle('is-active', j === i));
  };
  show(0);
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) show(steps.indexOf(e.target as HTMLElement));
    },
    { rootMargin: '-50% 0px -50% 0px' },
  );
  for (const s of steps) io.observe(s);
  return () => io.disconnect();
};
