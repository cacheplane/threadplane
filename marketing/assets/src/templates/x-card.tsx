import { CardShell } from './card-shell';
import type { CardInput } from '../types';
import type { CardAssets } from './registry';

export function XCard(input: CardInput, assets: CardAssets = { authorPhoto: null }) {
  return <CardShell input={input} assets={assets} headlineSize={76} padding="76px 84px" />;
}
