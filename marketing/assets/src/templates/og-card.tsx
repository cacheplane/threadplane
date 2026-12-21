import { CardShell } from './card-shell';
import type { CardInput } from '../types';
import type { CardAssets } from './registry';

export function OgCard(input: CardInput, assets: CardAssets = { authorPhoto: null }) {
  return <CardShell input={input} assets={assets} headlineSize={72} padding="72px 80px" />;
}
