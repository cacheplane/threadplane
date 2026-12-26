import { clock } from './src/clock';

// Tests stop guests by work alone. That is the same on every machine, while
// time is not when the test process has to wait for the processor. The time
// limit has its own test, with its own clock.
clock.now = () => 0;
