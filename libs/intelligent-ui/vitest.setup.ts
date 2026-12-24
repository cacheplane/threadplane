import { clock } from './src/clock';

// A guest gets 100 ms of wall time to start and 50 ms per operation. On a
// busy machine the test process can be set aside for longer than that in the
// middle of a guest call, and a valid program is then refused. Tests count
// the smaller of the wall time and the processor time this thread used since
// the last reading: never stricter than production, and blind to time the
// process did not run. Work that keeps the processor busy is still stopped.
const used = () => {
  const { user, system } = (
    process as typeof process & { threadCpuUsage?: typeof process.cpuUsage }
  ).threadCpuUsage?.() ?? process.cpuUsage();
  return (user + system) / 1000;
};
let wall = performance.now();
let cpu = used();
let now = wall;
clock.now = () => {
  const nextWall = performance.now();
  const nextCpu = used();
  now += Math.max(0, Math.min(nextWall - wall, nextCpu - cpu));
  wall = nextWall;
  cpu = nextCpu;
  return now;
};
