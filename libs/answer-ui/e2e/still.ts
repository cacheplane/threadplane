import type { Locator } from 'playwright';

/** An attribute of a shape once it stands still: shapes glide to a new place. */
export const still = (shape: Locator, name: string) =>
  shape.evaluate(async (el, attribute) => {
    // Longer than a glide, so the last value is where the answer put it.
    for (let last = el.getAttribute(attribute); ; ) {
      await new Promise((done) => setTimeout(done, 250));
      const now = el.getAttribute(attribute);
      if (now === last) return now;
      last = now;
    }
  }, name);
