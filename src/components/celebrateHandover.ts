export function celebrateHandover() {
  if (!Element.prototype.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const colors = ['#D97706', '#2D6A4F', '#FAF7F2', '#FEF3C7'];
  const burst = document.createElement('div');
  burst.setAttribute('aria-hidden', 'true');
  burst.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:9999';
  document.body.append(burst);
  window.setTimeout(() => burst.remove(), 1600);

  for (let index = 0; index < 80; index++) {
    const piece = document.createElement('span');
    piece.style.cssText = 'position:absolute;top:60%;left:50%;width:7px;height:4px';
    piece.style.backgroundColor = colors[index % colors.length];
    burst.append(piece);
    const drift = (Math.random() - 0.5) * 420;
    const rise = 60 + Math.random() * 140;
    piece.animate([
      { transform: 'translate(0, 0)' },
      { transform: `translate(${drift / 2}px, ${-rise}px) rotate(180deg)`, offset: 0.4 },
      { transform: `translate(${drift}px, 90px) rotate(420deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 600, fill: 'forwards' });
  }
}
