"""The Basic subset used by render_a2ui_surface. See libs/a2ui/schemas/v1."""

BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"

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
