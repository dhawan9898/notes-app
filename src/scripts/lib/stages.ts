// The stepped progress of work whose length nobody knows (.stages in components.css): the step in hand is lit, the ones before it
// are done, and a short note says what is being reported. Used by a run on the problem page and in the playground, and by the
// terminal while Linux starts.
export const RUN_STAGES = ['Compile', 'Link', 'Run'] as const;
export const stagesHtml = (names: readonly string[]) => `<ol class="stages">${names.map((n) => `<li>${n}</li>`).join('')}</ol>`;

/** Lights step `at` (0-based) and marks the steps before it as done. */
export function setStage(box: ParentNode, at: number) {
  box.querySelectorAll<HTMLElement>('.stages li').forEach((li, i) => { li.dataset.at = i < at ? 'done' : i === at ? 'now' : ''; });
}

/** Fills `box` with the stages of a run and the first message about it. */
export function showRun(box: HTMLElement, names: readonly string[], message: string) {
  box.innerHTML = `<div class="pending">${stagesHtml(names)}<p data-stage></p></div>`;
  box.querySelector('[data-stage]')!.textContent = message;
  setStage(box, 0);                                    // loading the compiler counts as the first stage
}

/** A message from the compiler (runner.ts): shows it and moves to the stage it is about. */
export function runProgress(box: ParentNode, message: string) {
  const note = box.querySelector('[data-stage]'); if (!note) return;
  note.textContent = message;
  const at = /^Running/.test(message) ? 2 : /^Linking/.test(message) ? 1 : /^Compiling/.test(message) ? 0 : -1;
  if (at >= 0) setStage(box, at);
}
