import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Preserve the app's relative imports in the isolated, installed-package build. */
export function copyStrandsRecipes(root, consumer, { topic, appPath }) {
  if (topic !== 'aws-strands') return;
  const shared = join(dirname(appPath), 'shared');
  mkdirSync(join(consumer, shared), { recursive: true });
  for (const file of ['approval-policy.ts', 'recovery.ts', 'receipt.ts']) {
    cpSync(join(root, shared, file), join(consumer, shared, file));
  }
}
