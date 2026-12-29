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
  if (document.documentElement.scrollWidth > innerWidth + 1)
    throw Error('The page scrolls sideways.');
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
    if (
      control.getBoundingClientRect().height < 44 ||
      (!control.matches('button') &&
        parseFloat(getComputedStyle(control).fontSize) < 16)
    )
      throw Error(
        'Check the touch size of ' + (control.id || control.textContent)
      );
  }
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
    slider.value = slider.max;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await until(
      () =>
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
  for (const panel of panels) retry(panel).click();
  await until(() => panels.every((p) => p.textContent.includes('240 g flour')));
  await report(stage);

  stage = 'table';
  change('ready');
  example('Weekly totals').click();
  await until(() =>
    panels.every((p) => p.textContent.includes('Monday · 3 km'))
  );
  await report(stage);
  document.body.classList.add('tables');
  for (const panel of panels) {
    const name = panel.id === 'angular' ? 'Angular' : 'React';
    stage = panel.id;
    panel.closest('section').scrollIntoView({ block: 'center' });
    status.textContent = name + ' · Tap Tuesday in the table.';
    const row = panel.querySelectorAll('tbody tr')[1];
    await new Promise((resolve) => {
      function tap(event) {
        if (!event.isTrusted || event.pointerType !== 'touch') return;
        row.removeEventListener('pointerup', tap);
        resolve();
      }
      row.addEventListener('pointerup', tap);
    });
    await until(() => panel.textContent.includes('Tuesday · 5 km'));
    await report(stage);
  }
  await report('passed');
  status.textContent = 'Passed · Both answers updated. You can close this tab.';
} catch (error) {
  status.textContent = 'Stopped at ' + stage + '. ' + error.message;
  await report('failed-' + stage).catch(() => {
    status.textContent += ' Reopen the latest phone link.';
  });
}
