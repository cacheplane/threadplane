'use client';
import type { ComponentType } from 'react';
import type { RuntimeOptions } from '@threadplane/a2ui';
import type { A2uiV1Catalogs } from '../v1/index.js';
import {
  registerFoundation,
  type FoundationComponentName,
} from '@threadplane/a2ui/foundation';
import {
  Badge,
  Banner,
  Card,
  Column,
  Divider,
  Icon,
  Image,
  ProgressIndicator,
  Row,
  Text,
} from './content.js';
import {
  Button,
  ButtonGroup,
  Checkbox,
  Chips,
  List,
  OptionSelector,
  RadioButton,
  SegmentedButton,
} from './choices.js';
import { Datepicker, TextField, Timepicker } from './fields.js';
import { Dialog } from './dialog.js';
import { Slider } from './slider.js';
import type { ViewProps } from './shared.js';
export { FoundationIcons } from './shared.js';

function visible(View: ComponentType<ViewProps>) {
  return function FoundationView(view: ViewProps) {
    const { props } = view.node;
    if (props['visible'] === false) return null;
    const weight = Number(props['weight']);
    return (
      <div
        className="a2ui-foundation"
        style={
          weight > 0 ? { flex: weight, minWidth: 0 } : { display: 'contents' }
        }
      >
        <View {...view} />
      </div>
    );
  };
}

/** Native React views for the experimental Foundation catalog. */
export const foundationViews = {
  Badge: visible(Badge),
  Banner: visible(Banner),
  Button: visible(Button),
  ButtonGroup: visible(ButtonGroup),
  Card: visible(Card),
  Checkbox: visible(Checkbox),
  Chips: visible(Chips),
  Column: visible(Column),
  Datepicker: visible(Datepicker),
  Dialog: visible(Dialog),
  Divider: visible(Divider),
  Icon: visible(Icon),
  IconButton: visible(Button),
  Image: visible(Image),
  List: visible(List),
  OptionSelector: visible(OptionSelector),
  ProgressIndicator: visible(ProgressIndicator),
  RadioButton: visible(RadioButton),
  Row: visible(Row),
  Search: visible(TextField),
  SegmentedButton: visible(SegmentedButton),
  Slider: visible(Slider),
  Switch: visible(Checkbox),
  Text: visible(Text),
  TextField: visible(TextField),
  Timepicker: visible(Timepicker),
} satisfies Record<FoundationComponentName, ComponentType<ViewProps>>;

/**
 * Opt in to the experimental Foundation catalog, functions and native views.
 * Load Material Symbols Outlined for built-in icons or provide replacements
 * and custom:<name> icons through the FoundationIcons context.
 */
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
