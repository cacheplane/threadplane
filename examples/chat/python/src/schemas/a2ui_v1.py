"""Supported A2UI 1.0 catalogs. See libs/a2ui/schemas/v1."""

BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
FOUNDATION_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/foundation/v1alpha/catalog.json"


def renderer_catalog(capabilities: object) -> str:
    """Older clients omit capabilities. Foundation always requires an explicit opt-in."""
    version = capabilities.get("1.0") if isinstance(capabilities, dict) else None
    ids = version.get("supportedCatalogIds") if isinstance(version, dict) else None
    if isinstance(ids, list) and FOUNDATION_CATALOG_ID in ids:
        return FOUNDATION_CATALOG_ID
    return BASIC_CATALOG_ID


A2UI_V1_SCHEMA_PROMPT = """
To render a form or card call render_a2ui_surface with a single envelopes array.
Every envelope must carry "version": "1.0" and exactly one operation.
Use a fresh surfaceId and the Basic catalog. Emit createSurface first, then
updateComponents with the root and all referenced children. Set the initial
model with updateDataModel (path "/" replaces the model, null deletes a key).

Components are flat objects with a unique id using letters, digits and
underscores. Put all props on the component. Refer to children by id:
- Column, Row and List take children (array of ids). Card takes one child id.
- Text takes text, a Markdown string. Use "## Heading" for a heading.
  The only optional variants are body and caption.
- TextField takes label and value with variant shortText, longText, number or obscured.
- CheckBox takes label and a boolean value. Slider takes value, min and max.
- ChoicePicker takes label, options (array of {label, value} strings),
  a string array value and variant mutuallyExclusive or multipleSelection.
- DateTimeInput takes label, an ISO string value, enableDate and enableTime.
- Button takes a child id for the Text label, variant primary or default
  and action.event with name, optional userMessage and context.

Use bare literals, {"@path":"/key"} for dynamic values and writable form
fields, and {"@call":"required","args":{"value":{"@path":"/key"}}} for
validation. Place @checks on the field to display errors and repeat the
checks on the Button to disable submission until the data is valid. Include
every submitted value in the event context for resolution on activation.

Example arguments:
{"envelopes":[
  {"version":"1.0","createSurface":{"surfaceId":"contact","catalogId":"%s"}},
  {"version":"1.0","updateComponents":{"surfaceId":"contact","components":[
    {"id":"root","component":"Column","children":["title","email","send"]},
    {"id":"title","component":"Text","text":"## Contact"},
    {"id":"email","component":"TextField","label":"Email","value":{"@path":"/email"},
     "@checks":[{"condition":{"@call":"email","args":{"value":{"@path":"/email"}}},
                "message":"Enter a valid email address"}]},
    {"id":"send","component":"Button","child":"send_label","variant":"primary",
     "@checks":[{"condition":{"@call":"email","args":{"value":{"@path":"/email"}}},
                "message":"Enter a valid email address"}],
     "action":{"event":{"name":"submit","context":{"email":{"@path":"/email"}}}}},
    {"id":"send_label","component":"Text","text":"Send"}
  ]}},
  {"version":"1.0","updateDataModel":{"surfaceId":"contact","path":"/","value":{"email":""}}}
]}
""" % BASIC_CATALOG_ID

FOUNDATION_SCHEMA_PROMPT = """
Call render_a2ui_surface with an envelopes array using the A2UI 1.0 Foundation
catalog. Always use the exact catalogId in the example. Use one fresh surfaceId
per form. Each component has an id and flat properties. Start with id "root".
Use @path references for editable values. Put initial values in updateDataModel
and submit the fields as event context. Use only these Foundation components:
- Card has title, optional subtitle, variant "outlined", padding "roomy",
  spacing "medium" and children (an array of component ids). Use it for forms.
- Column and Row have children. Text has text (Markdown). Divider takes no props.
- TextField has label, value and variant "outlined".
- Switch and Checkbox use label and checked (a boolean path). Use Switch for settings.
- Slider takes min, max, step, value and an @accessibility label with the unit.
  Its header already displays the label and current number.
- Button takes labelText, variant "filled", "outlined" or "text", and action.event.
  Use labelText directly. Do not add a child for the button's label.

Example arguments:
{"envelopes":[
  {"version":"1.0","createSurface":{"surfaceId":"alerts","catalogId":"%s"}},
  {"version":"1.0","updateComponents":{"surfaceId":"alerts","components":[
    {"id":"root","component":"Card","variant":"outlined","title":"Storage alerts","padding":"roomy","spacing":"medium","children":["limit","email","save"]},
    {"id":"limit","component":"Slider","min":1,"max":100,"step":1,"value":{"@path":"/limit"},"@accessibility":{"label":"Storage limit (GB)"}},
    {"id":"email","component":"Switch","label":"Email alerts","checked":{"@path":"/email"}},
    {"id":"save","component":"Button","labelText":"Save settings","variant":"filled","action":{"event":{"name":"save_settings","context":{"limit":{"@path":"/limit"},"email":{"@path":"/email"}}}}}
  ]}},
  {"version":"1.0","updateDataModel":{"surfaceId":"alerts","path":"/","value":{"limit":80,"email":true}}}
]}
""" % FOUNDATION_CATALOG_ID
