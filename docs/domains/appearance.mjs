const root = document.documentElement;
const appearance = document.getElementById('appearance');
const palettes = document.getElementById('palettes');
const darkLight = document.getElementById('light-mode');
const ink = document.getElementById('ink-mode');
const swatches = [...palettes.querySelectorAll('[data-palette]')];

function preference(key, value) {
  try {
    if (value !== undefined) localStorage.setItem('domains-' + key, value);
    return localStorage.getItem('domains-' + key);
  } catch { return null; }
}
function render(palette, light, monochrome) {
  root.dataset.palette = palette;
  root.dataset.mode = light ? 'light' : 'dark';
  root.dataset.ink = String(monochrome);
  darkLight.setAttribute('aria-pressed', String(light));
  darkLight.title = light ? 'Switch to dark mode' : 'Switch to light mode';
  darkLight.textContent = light ? '☾' : '☀';
  ink.setAttribute('aria-pressed', String(monochrome));
  for (const swatch of swatches)
    swatch.setAttribute('aria-pressed', String(swatch.dataset.palette === palette && !monochrome));
}
const saved = preference('palette');
render(swatches.some(button => button.dataset.palette === saved) ? saved : 'forest',
  preference('mode') === 'light', preference('ink') === 'true');

function showPalettes(open, focus = false) {
  palettes.hidden = !open;
  appearance.setAttribute('aria-expanded', String(open));
  if (open) (swatches.find(button => button.getAttribute('aria-pressed') === 'true') || swatches[0]).focus();
  else if (focus) appearance.focus();
}
appearance.onclick = () => showPalettes(palettes.hidden);
for (const swatch of swatches) swatch.onclick = () => {
  preference('palette', swatch.dataset.palette);
  preference('ink', 'false');
  render(swatch.dataset.palette, root.dataset.mode === 'light', false);
  showPalettes(false, true);
};
darkLight.onclick = () => {
  const light = root.dataset.mode !== 'light';
  preference('mode', light ? 'light' : 'dark');
  render(root.dataset.palette, light, root.dataset.ink === 'true');
};
ink.onclick = () => {
  const monochrome = root.dataset.ink !== 'true';
  preference('ink', String(monochrome));
  render(root.dataset.palette, root.dataset.mode === 'light', monochrome);
};
document.addEventListener('click', event => {
  if (!palettes.hidden && !event.target.closest('.appearance')) showPalettes(false);
});
document.addEventListener('keydown', event => {
  if (!palettes.hidden && event.key === 'Escape') showPalettes(false, true);
});
