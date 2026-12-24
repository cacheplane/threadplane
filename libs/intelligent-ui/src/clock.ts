// Guest deadlines are wall time. They read it here, so the test setup can
// supply a clock that leaves out time the test process spent set aside.
// Nothing a guest runs can reach this object.
export const clock = { now: () => performance.now() };
