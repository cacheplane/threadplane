// Runs only on the temporary phone server, against the gallery's real bindings.
const status = document.createElement('output');
status.setAttribute('aria-live', 'polite');
status.id = 'phone-status';
document.body.prepend(status);

const panels = ['#angular', '#react'].map((id) => document.querySelector(id));
const example = (title) =>
  Array.from(document.querySelectorAll('nav button')).find(
    (button) => button.textContent === title
  );
const phase = document.querySelector('#phase');
const change = (mode) => {
  phase.value = mode;
  phase.dispatchEvent(new Event('change', { bubbles: true }));
};
async function report(stage) {
  const response = await fetch(location.pathname + '/' + stage, {
    method: 'POST',
  });
  if (!response.ok) throw Error('Reopen the latest phone link.');
}

async function until(check) {
  const deadline = performance.now() + 15000;
  while (!check()) {
    if (performance.now() > deadline) throw Error('The answer did not update.');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1)
    throw Error('The page scrolls sideways.');
}

function checkTarget(control) {
  const { height, width } = control.getBoundingClientRect();
  if (height < 44 || width < 44)
    throw Error(
      'Check the touch size of ' + (control.id || control.textContent)
    );
}

async function touch(panel, control, instruction) {
  const name = panel.id === 'angular' ? 'Angular' : 'React';
  // A second pane can be in reach. Keep an early tap from dismissing its Retry.
  for (const other of panels) other.inert = other !== panel;
  status.textContent = name + ' · ' + instruction;
  checkTarget(control);
  control.scrollIntoView({ block: 'center' });
  await new Promise((resolve) => {
    function tapped(event) {
      if (!event.isTrusted || event.pointerType !== 'touch') return;
      control.removeEventListener('pointerup', tapped);
      resolve();
    }
    control.addEventListener('pointerup', tapped);
  });
}

let stage = 'geometry';
try {
  status.textContent = 'Checking the 3D view…';
  await report('opened');
  await until(() => example('Pyramid sections'));
  const controls = document.querySelectorAll(
    '#search, #theme, #phase, #reset, nav button'
  );
  for (const control of controls) {
    checkTarget(control);
    if (
      !control.matches('button') &&
      parseFloat(getComputedStyle(control).fontSize) < 16
    )
      throw Error('Check the font size of ' + control.id);
  }
  document.body.classList.add('exercise');
  if (document.querySelector('#name').textContent !== 'Pyramid sections')
    example('Pyramid sections').click();
  await until(() =>
    panels.every(
      (p) =>
        p.querySelector('input[type=range]') &&
        p.querySelector('svg')?.getBoundingClientRect().width > 0
    )
  );
  for (const panel of panels) {
    const slider = panel.querySelector('input[type=range]');
    await touch(panel, slider, 'Move Cut height to 4.');
    await until(
      () =>
        slider.value === slider.max &&
        panel.textContent.includes('just the apex') &&
        panel.querySelector('svg[aria-label="True section. Point · Area 0"]')
    );
  }
  await report(stage);

  stage = 'retry';
  status.textContent = 'Checking recovery…';
  example('Recipe scaling').click();
  change('error');
  const retry = (p) =>
    Array.from(p.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Retry'
    );
  await until(() => panels.every(retry));
  for (const panel of panels) {
    const button = retry(panel);
    const block = button.closest('.tp-answer-ui');
    if (
      block.getAttribute('aria-busy') !== 'false' ||
      block.querySelector('[role=status]')?.textContent.trim() !==
        'This interactive block is unavailable.'
    )
      throw Error('Missing failure notice.');
    await touch(panel, button, 'Tap Retry.');
    await until(
      () =>
        block.getAttribute('aria-busy') === 'false' &&
        block.textContent.includes('240 g flour')
    );
    if (document.activeElement !== block) throw Error('Retry lost focus.');
  }
  await report(stage);

  stage = 'table';
  change('ready');
  example('Weekly totals').click();
  await until(() =>
    panels.every((p) => p.textContent.includes('Monday · 3 km'))
  );
  await report(stage);
  for (const panel of panels) {
    stage = panel.id;
    const row = panel.querySelectorAll('tbody tr')[1];
    await touch(panel, row, 'Tap Tuesday in the table.');
    await until(
      () =>
        row.getAttribute('aria-current') === 'true' &&
        row.querySelector('button')?.getAttribute('aria-pressed') === 'true' &&
        panel.textContent.includes('Tuesday · 5 km')
    );
    await report(stage);
  }
  for (const panel of panels) panel.inert = false;
  await report('passed');
  status.textContent = 'Passed · Both answers updated. You can close this tab.';
} catch (error) {
  status.textContent = 'Stopped at ' + stage + '. ' + error.message;
  await report('failed-' + stage).catch(() => {
    status.textContent += ' Reopen the latest phone link.';
  });
}
