// Get started page: pick an area and a level, show the matching plan, save it as the reader's plan when they follow a link from it.
import { goal, setGoal, isGoal, settings } from './lib/settings';
import { $, $$, scrollBehavior } from './lib/ui';

const areas = $$<HTMLInputElement>('[data-start-area]'), levels = $$<HTMLInputElement>('[data-start-level]');
const step2 = $<HTMLFieldSetElement>('[data-start-step2]');
const value = (inputs: HTMLInputElement[]) => inputs.find((i) => i.checked)?.value;

function show(scroll: boolean) {
  const area = value(areas), level = value(levels);
  if (step2) step2.disabled = !area;
  let shown: HTMLElement | undefined;
  $$('[data-start-result]').forEach((r) => { r.hidden = r.dataset.startResult !== `${area}:${level}`; if (!r.hidden) shown = r; });
  if (shown && scroll) shown.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}
const save = () => { const g = { area: value(areas), level: value(levels) }; if (isGoal(g)) { setGoal(g); settings.flush(); } };

// returning to the page: show the saved plan
const g = goal();
if (g) { areas.forEach((i) => (i.checked = i.value === g.area)); levels.forEach((i) => (i.checked = i.value === g.level)); }
show(false);

areas.forEach((i) => i.addEventListener('change', () => { show(!!value(levels)); if (!value(levels)) step2?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' }); }));
levels.forEach((i) => i.addEventListener('change', () => show(true)));
$$('[data-start-go],[data-start-save]').forEach((a) => a.addEventListener('click', save));
