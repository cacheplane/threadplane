import type {
  Inbound,
  Outbound,
  Model,
  Json,
  Capabilities,
  TransportMetadata,
} from '../v1/index.js';
/** Exact wire version accepted by the runtime. */
export const A2UI_WIRE_VERSION = '1.0';
/** Media type for a single A2UI wire message. */
export const A2UI_MIME_TYPE = 'application/a2ui+json';
export { basicCatalogId as A2UI_BASIC_CATALOG_ID } from '../v1/protocol.js';

// --- Dynamic values ---
// A dynamic value is a bare literal, a data-model binding, or a client-side
// function call resolved through a client-side function registry.

/** JSON-pointer data-model binding. Absolute (`/a/b`) or relative inside templates. */
export type A2uiPathRef = {
  '@path': string;
};

/** Client-side function invocation (e.g. `formatString`, `required`). */
export type A2uiFunctionCall = {
  '@call': string;
  catalogId?: string;
  args?: Model;
};

/** String literal, data-model path reference, or client-side function call. */
export type DynamicString = string | A2uiPathRef | A2uiFunctionCall;
/** Numeric literal, data-model path reference, or client-side function call. */
export type DynamicNumber = number | A2uiPathRef | A2uiFunctionCall;
/** Boolean literal, data-model path reference, or client-side function call. */
export type DynamicBoolean = boolean | A2uiPathRef | A2uiFunctionCall;
/** String-list literal, data-model path reference, or client-side function call. */
export type DynamicStringList = string[] | A2uiPathRef | A2uiFunctionCall;
/** Any dynamic value position where the concrete type is component-defined. */
export type DynamicValue = Json;

// --- Children ---

/** Static child-id list, or a template stamped per element of a data-model list. */
export type A2uiChildren = string[] | { path: string; componentId: string };

// --- Actions ---

/** Dispatches a named event (with optional context) to the agent. */
export type A2uiEventAction = {
  event: {
    name: string;
    userMessage?: DynamicString;
    context?: Record<string, DynamicValue>;
  };
};

/** Executes a client-side function locally (e.g. `openUrl`). */
export type A2uiFunctionAction = {
  functionCall: A2uiFunctionCall;
};

/** Component action that sends an event to the agent or invokes a local function. */
export type A2uiAction = A2uiEventAction | A2uiFunctionAction;

// --- Validation checks (spec `CheckRule`) ---

/** Client-side validation condition paired with the message shown on failure. */
export type A2uiCheck = {
  /** A DynamicBoolean — typically a validator function call (`required`,
   * `regex`, `length`, `numeric`, `email`) or a logic combinator. The rule
   * passes when the condition resolves to `true`. */
  condition: A2uiPathRef | A2uiFunctionCall;
  /** Error message displayed when the check fails. */
  message?: string;
};

// --- Components (flat, discriminated by the `component` string) ---

/** Shared identity, catalog override, layout weight, and accessibility fields for an A2UI component. */
export type A2uiComponentBase = {
  id: string;
  component: string;
  /** Overrides the surface's default catalog for this component. */
  '@catalogId'?: string;
  '@metadata'?: Model;
  /** Flex-grow-like weight; only valid as a direct child of Row/Column. */
  weight?: number;
  /** Accessibility attributes (spec `AccessibilityAttributes`). */
  '@accessibility'?: Model;
};

/** Mixin for input components that support client-side validation checks. */
export type A2uiCheckable = {
  '@checks'?: A2uiCheck[];
};

/** Basic-catalog text component with a dynamic string and optional typographic variant. */
export type A2uiText = A2uiComponentBase & {
  component: 'Text';
  text: DynamicString;
  variant?: 'caption' | 'body';
};

/** Basic-catalog image component with a dynamic URL, description, and display options. */
export type A2uiImage = A2uiComponentBase & {
  component: 'Image';
  url: DynamicString;
  description?: DynamicString;
  fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scaleDown';
  variant?:
    | 'icon'
    | 'avatar'
    | 'smallFeature'
    | 'mediumFeature'
    | 'largeFeature'
    | 'header';
};

/** Basic-catalog icon component identified by a dynamic name or an SVG path. */
export type A2uiIcon = A2uiComponentBase & {
  component: 'Icon';
  name: DynamicString | { svgPath: string };
};

/** Basic-catalog video component whose media URL can be a literal or dynamic value. */
export type A2uiVideo = A2uiComponentBase & {
  component: 'Video';
  posterUrl?: DynamicString;
  url: DynamicString;
};

/** Basic-catalog audio player with a dynamic media URL and optional description. */
export type A2uiAudioPlayer = A2uiComponentBase & {
  component: 'AudioPlayer';
  url: DynamicString;
  description?: DynamicString;
};

type A2uiJustify =
  | 'start'
  | 'center'
  | 'end'
  | 'spaceAround'
  | 'spaceBetween'
  | 'spaceEvenly'
  | 'stretch';
type A2uiAlign = 'start' | 'center' | 'end' | 'stretch';

/** Basic-catalog horizontal container for static or templated children. */
export type A2uiRow = A2uiComponentBase & {
  component: 'Row';
  children: A2uiChildren;
  justify?: A2uiJustify;
  align?: A2uiAlign;
};

/** Basic-catalog vertical container for static or templated children. */
export type A2uiColumn = A2uiComponentBase & {
  component: 'Column';
  children: A2uiChildren;
  justify?: A2uiJustify;
  align?: A2uiAlign;
};

/** Basic-catalog list of static or templated children with configurable direction and alignment. */
export type A2uiList = A2uiComponentBase & {
  component: 'List';
  children: A2uiChildren;
  direction?: 'vertical' | 'horizontal';
  align?: A2uiAlign;
};

/** Basic-catalog card that wraps the component identified by its child ID. */
export type A2uiCard = A2uiComponentBase & {
  component: 'Card';
  child: string;
};

/** Basic-catalog tab container pairing dynamic tab titles with child component IDs. */
export type A2uiTabs = A2uiComponentBase & {
  component: 'Tabs';
  tabs: { title: DynamicString; child: string }[];
};

/** Basic-catalog modal referencing separate trigger and content component IDs. */
export type A2uiModal = A2uiComponentBase & {
  component: 'Modal';
  trigger: string;
  content: string;
};

/** Basic-catalog separator with an optional horizontal or vertical axis. */
export type A2uiDivider = A2uiComponentBase & {
  component: 'Divider';
  axis?: 'horizontal' | 'vertical';
};

/** Basic-catalog button that renders a child component and dispatches its configured action. */
export type A2uiButton = A2uiComponentBase &
  A2uiCheckable & {
    component: 'Button';
    child: string;
    variant?: 'default' | 'primary' | 'borderless';
    action: A2uiAction;
  };

/** Basic-catalog checkbox with dynamic label and boolean value plus optional validation checks. */
export type A2uiCheckBox = A2uiComponentBase &
  A2uiCheckable & {
    component: 'CheckBox';
    label: DynamicString;
    value: DynamicBoolean;
  };

/** Basic-catalog text input with a dynamic label and value, input variant, and optional validation. */
export type A2uiTextField = A2uiComponentBase &
  A2uiCheckable & {
    component: 'TextField';
    label: DynamicString;
    value: DynamicString;
    placeholder?: DynamicString;
    variant?: 'shortText' | 'longText' | 'number' | 'obscured';
  };

/** Basic-catalog date/time input with an ISO 8601 value and optional date, time, and range controls. */
export type A2uiDateTimeInput = A2uiComponentBase &
  A2uiCheckable & {
    component: 'DateTimeInput';
    /** ISO 8601 value. */
    value: DynamicString;
    enableDate?: boolean;
    enableTime?: boolean;
    min?: DynamicString;
    max?: DynamicString;
    label?: DynamicString;
  };

/** Basic-catalog single- or multiple-choice input whose selected values are a dynamic string list. */
export type A2uiChoicePicker = A2uiComponentBase &
  A2uiCheckable & {
    component: 'ChoicePicker';
    options: { label: DynamicString; value: string }[];
    value: DynamicStringList;
    variant?: 'mutuallyExclusive' | 'multipleSelection';
    displayStyle?: 'checkbox' | 'chips';
    filterable?: boolean;
    label?: DynamicString;
  };

/** Basic-catalog numeric slider with a dynamic value, fixed bounds, and optional validation checks. */
export type A2uiSlider = A2uiComponentBase &
  A2uiCheckable & {
    component: 'Slider';
    value: DynamicNumber;
    steps?: number;
    max: number;
    min?: number;
    label?: DynamicString;
  };

/** Union of the basic-catalog component shapes. */
export type A2uiCatalogComponent =
  | A2uiText
  | A2uiImage
  | A2uiIcon
  | A2uiVideo
  | A2uiAudioPlayer
  | A2uiRow
  | A2uiColumn
  | A2uiList
  | A2uiCard
  | A2uiTabs
  | A2uiModal
  | A2uiDivider
  | A2uiButton
  | A2uiCheckBox
  | A2uiTextField
  | A2uiDateTimeInput
  | A2uiChoicePicker
  | A2uiSlider;

/** A JSON component descriptor for Basic or a registered extension catalog. */
export type A2uiComponent = { id: string; component: string } & Model;
/** An inbound A2UI 1.0 operation with an explicit version. */
export type A2uiMessage = Inbound;
/** A user action with its current context, timestamp and originating component. */
export type A2uiActionMessage = Extract<Outbound, { action: unknown }>;
/** A structured failure sent to the agent, optionally scoped to a surface or call. */
export type A2uiErrorMessage = Extract<Outbound, { error: unknown }>;
/** Initial surface identity, catalog, optional components and model. */
export type A2uiCreateSurface = Extract<
  Inbound,
  { createSurface: unknown }
>['createSurface'];
/** A batch of component descriptors to add or replace by surface-local ID. */
export type A2uiUpdateComponents = Extract<
  Inbound,
  { updateComponents: unknown }
>['updateComponents'];
/** Replace or delete a value at a surface data path. */
export type A2uiUpdateDataModel = Extract<
  Inbound,
  { updateDataModel: unknown }
>['updateDataModel'];
/** Identifies the surface to release from the session. */
export type A2uiDeleteSurface = Extract<
  Inbound,
  { deleteSurface: unknown }
>['deleteSurface'];
/** Catalog IDs that the renderer advertises for each supported wire version. */
export type A2uiRendererCapabilities = Capabilities;
/** Explicitly shared model snapshots carried separately from a wire message. */
export type A2uiRendererDataModel = NonNullable<
  TransportMetadata['a2uiRendererDataModel']
>;
/** Detached surface descriptors and data for store consumers and read-only replay. */
export interface A2uiSurface {
  surfaceId: string;
  catalogId: string;
  components: readonly Readonly<A2uiComponent>[];
  dataModel: Model;
  sendDataModel?: boolean;
  metadata?: Model;
}
