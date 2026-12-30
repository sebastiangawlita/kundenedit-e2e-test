document.addEventListener('submit', e => { const f = e.target.dataset.frage; if (f && !confirm(f)) e.preventDefault(); });
document.addEventListener('change', e => { if (e.target.type === 'file') e.target.setCustomValidity(e.target.files[0]?.size > e.target.dataset.max ? 'Die Datei ist zu groß. Erlaubt sind 4 MB.' : ''); });
document.addEventListener('click', e => {
  if (e.target.closest('[data-drucken]')) print();
  if (e.target.matches('.kopieren')) { e.target.select(); navigator.clipboard?.writeText(e.target.value).catch(() => {}); }
});
const diagramm = document.querySelector('.diagramm');
if (diagramm) {
  diagramm.parentElement.scrollLeft = 9999; // am Handy zuerst die neuesten Monate zeigen
  const tipp = document.createElement('div'); tipp.className = 'tipp'; tipp.hidden = true; document.body.append(tipp);
  diagramm.addEventListener('pointermove', e => {
    const g = e.target.closest('[data-tipp]'); tipp.hidden = !g; if (!g) return;
    tipp.textContent = g.dataset.tipp;
    tipp.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - tipp.offsetWidth - 8)) + 'px'; tipp.style.top = e.clientY - tipp.offsetHeight - 10 + 'px';
  });
  diagramm.addEventListener('pointerleave', () => { tipp.hidden = true; });
}
const b = document.querySelector('.bestellung');
const rechnen = () => {
  const n = +b.elements.menge.value, euro = c => (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  b.querySelector('[data-menge]').textContent = n; b.querySelector('[data-ware]').textContent = euro(n * b.dataset.preis);
  b.querySelector('[data-summe]').textContent = euro(n * b.dataset.preis + +b.dataset.versand);
};
if (b) { b.elements.menge.addEventListener('change', rechnen); addEventListener('pageshow', rechnen); }
document.querySelector('nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
