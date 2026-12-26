// Dedicated Ubuntu VM totals include setup, descendants and runner services.
// The post hook executes even when a build or test fails.
const fs = require('node:fs');
const { join } = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { uptime } = require('node:os');

function busyTicks(stat) {
  // Linux already includes guest time in user/nice. Exclude idle, iowait and steal.
  const [cpu, user, nice, system, , , irq, softirq] = stat.split(/\s+/);
  const ticks = [user, nice, system, irq, softirq].map(Number);
  if (cpu !== 'cpu' || !ticks.every(Number.isSafeInteger)) throw Error('Invalid /proc/stat');
  return ticks.reduce((a, b) => a + b, 0);
}

function usedKiB(info) {
  const total = Number(/^MemTotal:\s+(\d+) kB/m.exec(info)?.[1]);
  const available = Number(/^MemAvailable:\s+(\d+) kB/m.exec(info)?.[1]);
  if (!(total > 0 && available >= 0 && available <= total)) throw Error('Invalid /proc/meminfo');
  return total - available;
}

function summarize(start, end, hz, samples) {
  if (!(hz > 0 && end >= start && samples.length && samples.every(Number.isFinite)))
    throw Error('Invalid runner counters');
  return {
    cpu_seconds: (end - start) / hz,
    peak_ram_mib: Math.ceil(Math.max(...samples) / 1024),
    ram_samples: samples.length,
  };
}

const cpu = () => busyTicks(fs.readFileSync('/proc/stat', 'utf8'));
const memory = () => usedKiB(fs.readFileSync('/proc/meminfo', 'utf8'));

function start() {
  const dir = fs.mkdtempSync(join(process.env.RUNNER_TEMP, 'runner-resources-'));
  const hz = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }));
  const state = { dir, hz, start: cpu(), time: uptime(), initial: memory() };
  fs.appendFileSync(process.env.GITHUB_STATE, 'metrics=' + JSON.stringify(state) + '\n');
  const sampler = spawn(process.execPath, [__filename, 'sample', dir], {
    stdio: 'ignore', detached: true,
    env: { RUNNER_TRACKING_ID: process.env.RUNNER_TRACKING_ID },
  });
  sampler.on('error', () => console.warn('::warning::RAM sampler could not start'));
  sampler.unref();
}

function sample(dir) {
  const file = join(dir, 'ram');
  const tick = () => {
    if (fs.existsSync(join(dir, 'stop')) || !fs.existsSync(dir)) return;
    fs.appendFileSync(file, memory() + '\n');
    setTimeout(tick, 1000);
  };
  tick();
}

function finish({ dir, hz, start, time, initial }) {
  fs.writeFileSync(join(dir, 'stop'), '');
  const end = cpu();
  const ram = join(dir, 'ram');
  const samples = fs.existsSync(ram)
    ? fs.readFileSync(ram, 'utf8').trim().split('\n').filter(Boolean).map(Number)
    : [];
  if (!samples.length) console.warn('::warning::No intermediate RAM samples');
  const record = {
    run_id: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
    job: process.env.GITHUB_JOB, elapsed_seconds: uptime() - time,
    ...summarize(start, end, hz, [initial, ...samples, memory()]),
  };
  console.log('RUNNER_RESOURCES ' + JSON.stringify(record));
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
    '### Runner resources',
    '',
    '| Busy CPU-seconds | Peak RAM (MiB) | Samples | Elapsed seconds |',
    '| ---: | ---: | ---: | ---: |',
    '| ' + [record.cpu_seconds, record.peak_ram_mib, record.ram_samples, record.elapsed_seconds].join(' | ') + ' |',
    '',
    'Dedicated VM from setup through cleanup. RAM is MemTotal minus MemAvailable, sampled every second.',
    '',
  ].join('\n'));
}

module.exports = { busyTicks, usedKiB, summarize };
if (require.main === module) {
  try {
    if (process.argv[2] === 'sample') sample(process.argv[3]);
    else if (process.env.STATE_metrics) finish(JSON.parse(process.env.STATE_metrics));
    else start();
  } catch (error) {
    // Observability must never change a test result.
    console.warn('::warning::Runner resource measurement unavailable: ' + error.message);
  }
}
