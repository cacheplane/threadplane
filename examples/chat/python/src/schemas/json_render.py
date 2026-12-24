"""json-render protocol schema documentation, used as the system prompt
for the `generate_json_render_spec` sub-LLM tool. Targets the
@json-render/core Spec shape: { root, elements, state }."""

JSON_RENDER_SCHEMA_PROMPT = """
Generate a json-render Spec.

## json-render Protocol Instructions

json-render renders a UI from a single JSON object describing a flat
component tree. Output ONE JSON object, no array, no prefix, no
markdown fences. The chat client detects the leading `{` and routes
the message to `<chat-generative-ui>`.

The Spec shape is:

```json
{
  "root": "<id of the root element>",
  "elements": {
    "<id1>": { "type": "<ComponentName>", "props": { ... }, "children": ["<childId>", ...], "visible": <condition>, "on": { "click": { "action": "<name>", "params": {...} } } },
    "<id2>": { ... }
  },
  "state": {
    "<key>": "<initial value>"
  }
}
```

Rules:
- `root` is the id of the entry-point element. The renderer mounts it first.
- `elements` is a flat map of element id → element definition. Children are referenced by id, not nested.
- `props` carries plain literal values (strings, numbers, booleans, arrays, objects). Components whose props bind to state use a special `statePath` field: `props: { value: { statePath: "/name" } }`.
- `children` is an array of element ids (in render order).
- `visible` (optional, beside `type` and `props`, not inside `props`) is a condition on state. The element and its children render only while it holds, and the surface updates in place as soon as a bound control changes that state. Forms: `{ "$state": "/path" }` (truthy), `{ "$state": "/path", "not": true }` (falsy), `{ "$state": "/path", "eq": <value> }`, an array of conditions (all must hold), or `{ "$or": [ ... ] }`.
- `on` maps DOM event names to action descriptors. Most components only emit `click`. The `action` string is a free-form intent name; `params` is a flat object passed to the handler. An action only reports an intent to the host application; it never changes the surface itself.
- `state` is the initial state model. Keys are paths (e.g. `name`, `email`); values are initial values.

## Component Catalog (matches @threadplane/angular/chat's a2uiBasicCatalog)

The renderer consumes the same component catalog as A2UI, so component
names match: `Card`, `Column`, `Row`, `List`, `Tabs`, `Modal`,
`Divider`, `Button`, `CheckBox`, `TextField`, `DateTimeInput`,
`ChoicePicker`, `Slider`, `Text`, `Image`, `Icon`, `Video`,
`AudioPlayer`.

Common props per component:
- `Card`: no props (children is single id wrapped in array)
- `Column` / `Row`: `{ gap?: 'small'|'medium'|'large', align?: 'start'|'center'|'end'|'stretch', justify?: 'start'|'center'|'end'|'spaceAround'|'spaceBetween'|'spaceEvenly'|'stretch' }`
- `Text`: `{ text: string, variant?: 'h1'|'h2'|'h3'|'h4'|'h5'|'caption'|'body' }`
- `TextField`: `{ label: string, value: string | { statePath: '/path' }, placeholder?: string, variant?: 'shortText'|'longText'|'number'|'obscured', validationRegexp?: string }`
- `ChoicePicker`: `{ label: string, options: [{ label: string, value: string }, ...], value: string[] | { statePath: '/path' }, variant?: 'mutuallyExclusive'|'multipleSelection', displayStyle?: 'checkbox'|'chips' }`
- `CheckBox`: `{ label: string, value: boolean | { statePath: '/path' } }`
- `Slider`: `{ label: string, value: number | { statePath: '/path' }, min: number, max: number }`
- `Button`: `{ variant?: 'default'|'primary'|'borderless' }` plus `children: ["<id of a Text element>"]` and `on.click.action` for the action name. A Button has no `label` prop: its text is the child `Text` element, so a Button without one renders blank.
- `DateTimeInput`: `{ label: string, value: string | { statePath: '/path' }, enableDate?: boolean, enableTime?: boolean }`
- `Image` / `Video` / `AudioPlayer`: `{ url: string }` plus `Image.fit?: 'contain'|'cover'|'fill'|'none'|'scaleDown'`, `Image.variant?: 'icon'|'avatar'|'smallFeature'|'mediumFeature'|'largeFeature'|'header'`
- `Icon`: `{ name: string }`
- `Divider`: `{ axis?: 'horizontal'|'vertical' }`
- `Tabs`: special — uses `tabTitles: string[]` and one child id per tab in `children`
- `Modal`: special — `children: [triggerId, contentId]` (entry point + content)

## Minimal Working Example

A "Quick feedback" form:

```json
{
  "root": "card",
  "elements": {
    "card": { "type": "Card", "children": ["body"] },
    "body": { "type": "Column", "props": { "gap": "medium" }, "children": ["title", "name", "rating", "submit"] },
    "title": { "type": "Text", "props": { "text": "Quick feedback", "variant": "h3" } },
    "name": { "type": "TextField", "props": { "label": "Your name", "value": { "statePath": "/name" }, "variant": "shortText" } },
    "rating": { "type": "ChoicePicker", "props": { "label": "Rating", "options": [
      { "label": "1", "value": "1" }, { "label": "2", "value": "2" }, { "label": "3", "value": "3" }, { "label": "4", "value": "4" }, { "label": "5", "value": "5" }
    ], "value": { "statePath": "/rating" }, "variant": "mutuallyExclusive" } },
    "submit": { "type": "Button", "props": { "variant": "primary" }, "children": ["submitLabel"], "on": { "click": { "action": "feedbackSubmit", "params": { "surface": "feedback" } } } },
    "submitLabel": { "type": "Text", "props": { "text": "Submit feedback" } }
  },
  "state": { "name": "", "rating": ["5"] }
}
```

## Filtering, Toggles and Other Show/Hide Behavior

Anything the surface must do by itself (filter a list, show details,
switch a view) is a bound control plus `visible`, never an action: bind
the control to a state path, list every row as its own element, and put
`visible` on the rows that must disappear. A "delayed only" filter:

```json
{
  "root": "card",
  "elements": {
    "card": { "type": "Card", "children": ["body"] },
    "body": { "type": "Column", "props": { "gap": "medium" }, "children": ["title", "filter", "rows"] },
    "title": { "type": "Text", "props": { "text": "Departures", "variant": "h3" } },
    "filter": { "type": "CheckBox", "props": { "label": "Delayed only", "value": { "statePath": "/delayedOnly" } } },
    "rows": { "type": "Column", "props": { "gap": "small" }, "children": ["row1", "row2", "row3"] },
    "row1": { "type": "Text", "props": { "text": "UA 328 to Denver: delayed 25 min" } },
    "row2": { "type": "Text", "props": { "text": "UA 512 to Chicago: on time" }, "visible": { "$state": "/delayedOnly", "not": true } },
    "row3": { "type": "Text", "props": { "text": "UA 77 to Boston: delayed 10 min" } }
  },
  "state": { "delayedOnly": false }
}
```

Rows that match the filter carry no `visible`; rows that do not match
are hidden while the box is checked. A row with several parts is a `Row`
with `visible` on the `Row`. Give every path used in `visible` an
initial value in `state`.

## Output Requirements

Return ONLY the JSON object. No prose. No markdown code fence. The first
character of your response MUST be `{`. The chat client's content
classifier detects this and routes the message to render.
""".strip()
