import type { Type } from '@angular/core';
import type { RuntimeOptions } from '@threadplane/a2ui';
import type { A2uiV1Catalogs } from '@threadplane/angular/a2ui/v1';
import {
  registerFoundation,
  type FoundationComponentName,
} from '@threadplane/a2ui/foundation';
import type { A2uiV1View } from '@threadplane/angular/a2ui/v1';
import { Button, Toggle } from './buttons';
import {
  Chips,
  List,
  OptionSelector,
  RadioButton,
  SegmentedButton,
} from './choices';
import { Dialog } from './dialog';
import {
  Badge,
  Banner,
  Divider,
  Icon,
  ImageView,
  ProgressIndicator,
  TextView,
} from './display';
import { TextField, Datepicker, Timepicker } from './fields';
import { Flow, Card } from './layout';
import { Slider } from './slider';

export { FOUNDATION_ICONS } from './shared';

/** Standalone native views for the opt-in Foundation catalog. */
export const foundationViews: Readonly<
  Record<FoundationComponentName, Type<A2uiV1View>>
> = {
  Column: Flow,
  Row: Flow,
  Icon,
  Image: ImageView,
  Text: TextView,
  Badge,
  Banner,
  Button,
  ButtonGroup: Flow,
  IconButton: Button,
  SegmentedButton,
  Card,
  Checkbox: Toggle,
  Chips,
  Datepicker,
  Timepicker,
  Dialog,
  Divider,
  List,
  OptionSelector,
  ProgressIndicator,
  RadioButton,
  Search: TextField,
  Slider,
  Switch: Toggle,
  TextField,
};

/** Opt in to the experimental Foundation catalog, functions and native views. */
export function experimentalFoundation(
  overrides: Partial<
    Record<FoundationComponentName, A2uiV1Catalogs[string][string]>
  > = {}
): { runtime: RuntimeOptions; catalogs: A2uiV1Catalogs } {
  return registerFoundation<A2uiV1Catalogs[string][string]>({
    ...foundationViews,
    ...overrides,
  });
}
