// Copyright 2024 Google LLC. Apache-2.0. See NOTICE.md.
// Foundation alpha.12 without prose or unused union definitions. Verified against schemas/v1/foundation.json.
export const foundationSchema = {
  "protocolVersion": "1.0",
  "catalogId": "https://a2ui.org/specification/v1_0/catalogs/foundation/v1alpha/catalog.json",
  "components": {
    "Column": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Column"
        },
        "children": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "justify": {
          "type": "string",
          "enum": [
            "start",
            "center",
            "end",
            "spaceBetween",
            "spaceAround",
            "spaceEvenly"
          ],
          "default": "start"
        },
        "align": {
          "type": "string",
          "enum": [
            "center",
            "end",
            "start",
            "stretch"
          ],
          "default": "stretch"
        },
        "spacing": {
          "$ref": "#/$defs/Spacing",
          "default": "small"
        },
        "padding": {
          "$ref": "#/$defs/ContainerPadding",
          "default": "none"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "children"
      ]
    },
    "Row": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Row"
        },
        "children": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "justify": {
          "type": "string",
          "enum": [
            "center",
            "end",
            "spaceAround",
            "spaceBetween",
            "spaceEvenly",
            "start"
          ],
          "default": "start"
        },
        "align": {
          "type": "string",
          "enum": [
            "start",
            "center",
            "end",
            "stretch",
            "baseline"
          ],
          "default": "stretch"
        },
        "spacing": {
          "$ref": "#/$defs/Spacing",
          "default": "extra-small"
        },
        "padding": {
          "$ref": "#/$defs/ContainerPadding",
          "default": "none"
        },
        "overflow": {
          "type": "string",
          "enum": [
            "none",
            "wrap",
            "scroll",
            "stack"
          ],
          "default": "none"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "children"
      ]
    },
    "Icon": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Icon"
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ],
          "default": "medium"
        },
        "iconColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "icon"
      ]
    },
    "Image": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Image"
        },
        "url": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "altText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ]
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "url"
      ]
    },
    "Text": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Text"
        },
        "text": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "textStyle": {
          "$ref": "#/$defs/TypographyToken",
          "default": "sys-typescale-body"
        },
        "textColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "text"
      ]
    },
    "Badge": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Badge"
        },
        "variant": {
          "type": "string",
          "enum": [
            "small",
            "large",
            "label"
          ],
          "default": "large"
        },
        "text": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "child": {
          "$ref": "common_types.json#/$defs/ComponentId"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Banner": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Banner"
        },
        "title": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "text": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "image": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "actions": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "label": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "action": {
                "$ref": "common_types.json#/$defs/Action"
              }
            },
            "additionalProperties": false,
            "required": [
              "label"
            ]
          }
        },
        "closeButton": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "contentColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "text"
      ]
    },
    "Button": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Button"
        },
        "variant": {
          "type": "string",
          "enum": [
            "elevated",
            "filled",
            "tonal",
            "outlined",
            "text"
          ],
          "default": "filled"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ],
          "default": "medium"
        },
        "labelText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "selected": {
          "$ref": "common_types.json#/$defs/DynamicBoolean"
        },
        "leadingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "tooltip": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "color": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "ButtonGroup": {
      "type": "object",
      "properties": {
        "component": {
          "const": "ButtonGroup"
        },
        "variant": {
          "type": "string",
          "enum": [
            "standard",
            "connected"
          ],
          "default": "standard"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ],
          "default": "medium"
        },
        "children": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "children"
      ]
    },
    "IconButton": {
      "type": "object",
      "properties": {
        "component": {
          "const": "IconButton"
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "variant": {
          "type": "string",
          "enum": [
            "standard",
            "filled",
            "tonal",
            "outlined"
          ],
          "default": "standard"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ],
          "default": "medium"
        },
        "width": {
          "type": "string",
          "enum": [
            "narrow",
            "default",
            "wide"
          ],
          "default": "default"
        },
        "selected": {
          "$ref": "common_types.json#/$defs/DynamicBoolean"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "tooltip": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "color": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "icon"
      ]
    },
    "SegmentedButton": {
      "type": "object",
      "properties": {
        "component": {
          "const": "SegmentedButton"
        },
        "options": {
          "oneOf": [
            {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "value": {
                    "type": "string"
                  },
                  "labelText": {
                    "$ref": "common_types.json#/$defs/DynamicString"
                  },
                  "icon": {
                    "$ref": "#/$defs/DynamicIconValue"
                  },
                  "tooltip": {
                    "$ref": "common_types.json#/$defs/DynamicString"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "value"
                ]
              }
            },
            {
              "$ref": "common_types.json#/$defs/DataBinding"
            }
          ]
        },
        "selectedValues": {
          "$ref": "common_types.json#/$defs/DynamicStringList"
        },
        "multiSelect": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "options"
      ]
    },
    "Card": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Card"
        },
        "title": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "subtitle": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "variant": {
          "type": "string",
          "enum": [
            "elevated",
            "filled",
            "outlined"
          ],
          "default": "elevated"
        },
        "children": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "spacing": {
          "$ref": "#/$defs/Spacing",
          "default": "small"
        },
        "padding": {
          "$ref": "#/$defs/ContainerPadding",
          "default": "compact"
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Checkbox": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "Checkbox"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "checked": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "indeterminate": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Chips": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Chips"
        },
        "variant": {
          "type": "string",
          "enum": [
            "filter-single",
            "filter-multiple",
            "input",
            "assist",
            "suggestion"
          ],
          "default": "filter-single"
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "options": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "label": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "value": {
                "type": "string"
              },
              "icon": {
                "$ref": "#/$defs/DynamicIconValue"
              },
              "trailingIcon": {
                "$ref": "#/$defs/DynamicIconValue"
              },
              "selected": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "disabled": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "action": {
                "$ref": "common_types.json#/$defs/Action"
              }
            },
            "additionalProperties": false,
            "required": [
              "label"
            ]
          }
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "options"
      ]
    },
    "Datepicker": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "Datepicker"
        },
        "variant": {
          "type": "string",
          "enum": [
            "picker",
            "input",
            "range-picker",
            "range-input"
          ],
          "default": "picker"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "endDate": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "placeholder": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "minDate": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "maxDate": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Timepicker": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "Timepicker"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "placeholder": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "variant": {
          "type": "string",
          "enum": [
            "dial",
            "input"
          ],
          "default": "dial"
        },
        "is24Hour": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Dialog": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Dialog"
        },
        "variant": {
          "type": "string",
          "enum": [
            "basic",
            "full-screen"
          ],
          "default": "basic"
        },
        "title": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "supportingText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "open": {
          "$ref": "common_types.json#/$defs/DynamicBoolean"
        },
        "trigger": {
          "$ref": "common_types.json#/$defs/ComponentId"
        },
        "children": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "actions": {
          "$ref": "common_types.json#/$defs/ChildList"
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "open"
      ]
    },
    "Divider": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Divider"
        },
        "variant": {
          "type": "string",
          "enum": [
            "full-width",
            "inset",
            "middle-inset"
          ],
          "default": "full-width"
        },
        "vertical": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "dividerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "List": {
      "type": "object",
      "properties": {
        "component": {
          "const": "List"
        },
        "variant": {
          "type": "string",
          "enum": [
            "standard",
            "segmented"
          ],
          "default": "standard"
        },
        "size": {
          "type": "string",
          "enum": [
            "one-line",
            "two-line",
            "three-line"
          ],
          "default": "one-line"
        },
        "items": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "headline": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "supportingText": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "trailingSupportingText": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "badge": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "leadingIcon": {
                "$ref": "#/$defs/DynamicIconValue"
              },
              "trailingIcon": {
                "$ref": "#/$defs/DynamicIconValue"
              },
              "leadingAvatar": {
                "$ref": "common_types.json#/$defs/DynamicString"
              },
              "selected": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "disabled": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "action": {
                "$ref": "common_types.json#/$defs/Action"
              }
            },
            "additionalProperties": false,
            "required": [
              "headline"
            ]
          }
        },
        "divider": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "items"
      ]
    },
    "OptionSelector": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "OptionSelector"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "options": {
          "oneOf": [
            {
              "type": "array",
              "items": {
                "oneOf": [
                  {
                    "type": "string"
                  },
                  {
                    "$ref": "#/$defs/SelectOption"
                  }
                ]
              }
            },
            {
              "$ref": "common_types.json#/$defs/DataBinding"
            }
          ]
        },
        "selectedValues": {
          "$ref": "common_types.json#/$defs/DynamicStringList"
        },
        "multiSelect": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "placeholder": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "options"
      ]
    },
    "ProgressIndicator": {
      "type": "object",
      "properties": {
        "component": {
          "const": "ProgressIndicator"
        },
        "variant": {
          "type": "string",
          "enum": [
            "linear",
            "circular"
          ],
          "default": "linear"
        },
        "behavior": {
          "type": "string",
          "enum": [
            "determinate",
            "indeterminate"
          ],
          "default": "determinate"
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "indicatorColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "RadioButton": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "RadioButton"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "options": {
          "oneOf": [
            {
              "type": "array",
              "items": {
                "$ref": "#/$defs/SelectOption"
              }
            },
            {
              "$ref": "common_types.json#/$defs/DataBinding"
            }
          ]
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component",
        "options",
        "value"
      ]
    },
    "Search": {
      "type": "object",
      "properties": {
        "component": {
          "const": "Search"
        },
        "inputText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "supportingText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "leadingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "trailingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "containerColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Slider": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "Slider"
        },
        "variant": {
          "type": "string",
          "enum": [
            "standard",
            "centered",
            "range",
            "discrete"
          ],
          "default": "standard"
        },
        "orientation": {
          "type": "string",
          "enum": [
            "horizontal",
            "vertical"
          ],
          "default": "horizontal"
        },
        "size": {
          "type": "string",
          "enum": [
            "extra-small",
            "small",
            "medium",
            "large",
            "extra-large"
          ],
          "default": "extra-small"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "leadingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "trailingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "leadingText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "trailingText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "endValue": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "min": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "max": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "step": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "activeTrackColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "Switch": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "Switch"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "checked": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "icon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "selectionColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    },
    "TextField": {
      "type": "object",
      "allOf": [
        {
          "$ref": "common_types.json#/$defs/Checkable"
        }
      ],
      "properties": {
        "component": {
          "const": "TextField"
        },
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "showRequiredIndicator": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "value": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "placeholder": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "variant": {
          "type": "string",
          "enum": [
            "filled",
            "outlined"
          ],
          "default": "outlined"
        },
        "type": {
          "type": "string",
          "enum": [
            "text",
            "email",
            "number",
            "tel",
            "url"
          ],
          "default": "text"
        },
        "multiline": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "rows": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "leadingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "trailingIcon": {
          "$ref": "#/$defs/DynamicIconValue"
        },
        "prefixText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "suffixText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "maxLength": {
          "$ref": "common_types.json#/$defs/DynamicNumber"
        },
        "helperText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "errorText": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "disabled": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "readOnly": {
          "$ref": "common_types.json#/$defs/DynamicBoolean",
          "default": false
        },
        "action": {
          "$ref": "common_types.json#/$defs/Action"
        },
        "validationRegexp": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "focusColor": {
          "$ref": "#/$defs/ColorValue"
        },
        "containerShape": {
          "$ref": "#/$defs/ShapeToken"
        },
        "weight": {
          "$ref": "#/$defs/Weight"
        },
        "visible": {
          "$ref": "#/$defs/Visible"
        }
      },
      "required": [
        "component"
      ]
    }
  },
  "functions": {
    "areComponentsValid": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "areComponentsValid"
        },
        "args": {
          "type": "object",
          "properties": {
            "componentIds": {
              "type": "array",
              "items": {
                "type": "string"
              }
            }
          },
          "required": [
            "componentIds"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "dateIsBeforeOrEqual": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "dateIsBeforeOrEqual"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "dateIsBefore": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "dateIsBefore"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "dateEquals": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "dateEquals"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "required": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "required"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {}
          },
          "required": [
            "value"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "validationResult"
    },
    "regex": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "regex"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "pattern": {
              "type": "string"
            }
          },
          "required": [
            "value",
            "pattern"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "validationResult"
    },
    "length": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "length"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "oneOf": [
                {
                  "type": "string"
                },
                {
                  "type": "array"
                },
                {
                  "$ref": "common_types.json#/$defs/DataBinding"
                },
                {
                  "$ref": "common_types.json#/$defs/FunctionCall"
                }
              ]
            },
            "min": {
              "type": "integer",
              "minimum": 0
            },
            "max": {
              "type": "integer",
              "minimum": 0
            }
          },
          "required": [
            "value"
          ],
          "anyOf": [
            {
              "required": [
                "min"
              ]
            },
            {
              "required": [
                "max"
              ]
            }
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "validationResult"
    },
    "numeric": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "numeric"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "min": {
              "type": "number"
            },
            "max": {
              "type": "number"
            }
          },
          "required": [
            "value"
          ],
          "anyOf": [
            {
              "required": [
                "min"
              ]
            },
            {
              "required": [
                "max"
              ]
            }
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "validationResult"
    },
    "email": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "email"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "validationResult"
    },
    "formatString": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "formatString"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "string"
    },
    "formatNumber": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "formatNumber"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "decimals": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "grouping": {
              "$ref": "common_types.json#/$defs/DynamicBoolean"
            }
          },
          "required": [
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "string"
    },
    "formatCurrency": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "formatCurrency"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "currency": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "decimals": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "grouping": {
              "$ref": "common_types.json#/$defs/DynamicBoolean"
            }
          },
          "required": [
            "currency",
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "string"
    },
    "formatDate": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "formatDate"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            },
            "format": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "format",
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "string"
    },
    "pluralize": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "pluralize"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "zero": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "one": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "two": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "few": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "many": {
              "$ref": "common_types.json#/$defs/DynamicString"
            },
            "other": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "value",
            "other"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "string"
    },
    "openUrl": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "openUrl"
        },
        "args": {
          "type": "object",
          "properties": {
            "url": {
              "$ref": "common_types.json#/$defs/DynamicString"
            }
          },
          "required": [
            "url"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "void",
      "requiresUserActivation": true
    },
    "and": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "and"
        },
        "args": {
          "type": "object",
          "properties": {
            "values": {
              "type": "array",
              "items": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "minItems": 2
            }
          },
          "required": [
            "values"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "or": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "or"
        },
        "args": {
          "type": "object",
          "properties": {
            "values": {
              "type": "array",
              "items": {
                "$ref": "common_types.json#/$defs/DynamicBoolean"
              },
              "minItems": 2
            }
          },
          "required": [
            "values"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "not": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "not"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicBoolean"
            }
          },
          "required": [
            "value"
          ],
          "unevaluatedProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "setValue": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "setValue"
        },
        "args": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string"
            },
            "value": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            }
          },
          "required": [
            "path",
            "value"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "void",
      "requiresUserActivation": true
    },
    "toggleValue": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "toggleValue"
        },
        "args": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string"
            }
          },
          "required": [
            "path"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "void",
      "requiresUserActivation": true
    },
    "adjustValue": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "adjustValue"
        },
        "args": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string"
            },
            "delta": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "min": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "max": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "path",
            "delta"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "void",
      "requiresUserActivation": true
    },
    "add": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "add"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "subtract": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "subtract"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "multiply": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "multiply"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "divide": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "divide"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "round": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "round"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "decimals": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "value"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "clamp": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "clamp"
        },
        "args": {
          "type": "object",
          "properties": {
            "value": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "min": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "max": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            }
          },
          "required": [
            "value"
          ],
          "anyOf": [
            {
              "required": [
                "min"
              ]
            },
            {
              "required": [
                "max"
              ]
            }
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "aggregate": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "aggregate"
        },
        "args": {
          "type": "object",
          "properties": {
            "items": {
              "oneOf": [
                {
                  "$ref": "common_types.json#/$defs/DataBinding"
                },
                {
                  "type": "array",
                  "items": {
                    "$ref": "common_types.json#/$defs/DynamicValue"
                  }
                },
                {
                  "$ref": "common_types.json#/$defs/FunctionCall"
                }
              ]
            },
            "op": {
              "type": "string",
              "enum": [
                "sum",
                "count",
                "avg",
                "min",
                "max"
              ]
            },
            "field": {
              "type": "string"
            },
            "weightField": {
              "type": "string"
            }
          },
          "required": [
            "items",
            "op"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "number"
    },
    "equals": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "equals"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            }
          },
          "required": [
            "a",
            "b"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "compare": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "compare"
        },
        "args": {
          "type": "object",
          "properties": {
            "a": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "b": {
              "$ref": "common_types.json#/$defs/DynamicNumber"
            },
            "op": {
              "type": "string",
              "enum": [
                "gt",
                "gte",
                "lt",
                "lte",
                "eq",
                "neq"
              ]
            }
          },
          "required": [
            "a",
            "b",
            "op"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "boolean"
    },
    "select": {
      "type": "object",
      "properties": {
        "@call": {
          "const": "select"
        },
        "args": {
          "type": "object",
          "properties": {
            "condition": {
              "$ref": "common_types.json#/$defs/DynamicBoolean"
            },
            "then": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            },
            "else": {
              "$ref": "common_types.json#/$defs/DynamicValue"
            }
          },
          "required": [
            "condition",
            "then",
            "else"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "@call",
        "args"
      ],
      "returnType": "any"
    }
  },
  "$defs": {
    "SelectOption": {
      "type": "object",
      "properties": {
        "label": {
          "$ref": "common_types.json#/$defs/DynamicString"
        },
        "value": {
          "type": "string"
        }
      },
      "required": [
        "label",
        "value"
      ],
      "additionalProperties": false
    },
    "Spacing": {
      "type": "string",
      "enum": [
        "none",
        "extra-extra-small",
        "extra-small",
        "small",
        "medium",
        "large",
        "extra-large",
        "extra-extra-large"
      ]
    },
    "ContainerPadding": {
      "type": "string",
      "enum": [
        "none",
        "compact",
        "roomy"
      ]
    },
    "Weight": {
      "type": "number"
    },
    "Visible": {
      "$ref": "common_types.json#/$defs/DynamicBoolean",
      "default": true
    },
    "ColorToken": {
      "type": "string",
      "enum": [
        "sys-color-background",
        "sys-color-foreground",
        "sys-color-foreground-muted",
        "sys-color-surface",
        "sys-color-surface-muted",
        "sys-color-primary",
        "sys-color-primary-foreground",
        "sys-color-brand",
        "sys-color-brand-foreground",
        "sys-color-outline",
        "sys-color-info",
        "sys-color-info-foreground",
        "sys-color-success",
        "sys-color-success-foreground",
        "sys-color-warning",
        "sys-color-warning-foreground",
        "sys-color-danger",
        "sys-color-danger-foreground"
      ]
    },
    "CustomColor": {
      "type": "object",
      "properties": {
        "lightMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        },
        "darkMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        },
        "mediumContrastLightMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        },
        "mediumContrastDarkMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        },
        "highContrastLightMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        },
        "highContrastDarkMode": {
          "type": "string",
          "pattern": "^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$"
        }
      },
      "additionalProperties": false,
      "required": [
        "lightMode"
      ]
    },
    "ColorValue": {
      "oneOf": [
        {
          "$ref": "#/$defs/ColorToken"
        },
        {
          "$ref": "#/$defs/CustomColor"
        }
      ]
    },
    "TypographyToken": {
      "type": "string",
      "enum": [
        "sys-typescale-headline",
        "sys-typescale-title",
        "sys-typescale-body",
        "sys-typescale-label",
        "sys-typescale-caption"
      ]
    },
    "ShapeToken": {
      "type": "string",
      "enum": [
        "sys-shape-none",
        "sys-shape-small",
        "sys-shape-medium",
        "sys-shape-large",
        "sys-shape-full"
      ]
    },
    "IconToken": {
      "type": "string",
      "enum": [
        "sys-icon-activity",
        "sys-icon-arrow-left",
        "sys-icon-arrow-right",
        "sys-icon-bell",
        "sys-icon-book",
        "sys-icon-bookmark",
        "sys-icon-calendar",
        "sys-icon-car",
        "sys-icon-check",
        "sys-icon-check-circle",
        "sys-icon-chevron-down",
        "sys-icon-chevron-left",
        "sys-icon-chevron-right",
        "sys-icon-chevron-up",
        "sys-icon-clock",
        "sys-icon-close",
        "sys-icon-compass",
        "sys-icon-copy",
        "sys-icon-credit-card",
        "sys-icon-delete",
        "sys-icon-download",
        "sys-icon-droplet",
        "sys-icon-edit",
        "sys-icon-error",
        "sys-icon-external-link",
        "sys-icon-eye",
        "sys-icon-eye-off",
        "sys-icon-file",
        "sys-icon-filter",
        "sys-icon-folder",
        "sys-icon-globe",
        "sys-icon-grid",
        "sys-icon-headphones",
        "sys-icon-heart",
        "sys-icon-heart-pulse",
        "sys-icon-help",
        "sys-icon-home",
        "sys-icon-info",
        "sys-icon-link",
        "sys-icon-list",
        "sys-icon-lock",
        "sys-icon-mail",
        "sys-icon-map-pin",
        "sys-icon-menu",
        "sys-icon-mic",
        "sys-icon-minus",
        "sys-icon-moon",
        "sys-icon-more",
        "sys-icon-music",
        "sys-icon-paperclip",
        "sys-icon-pause",
        "sys-icon-phone",
        "sys-icon-pill",
        "sys-icon-plane",
        "sys-icon-play",
        "sys-icon-plus",
        "sys-icon-rain",
        "sys-icon-refresh",
        "sys-icon-search",
        "sys-icon-send",
        "sys-icon-server",
        "sys-icon-settings",
        "sys-icon-share",
        "sys-icon-shield",
        "sys-icon-shopping-bag",
        "sys-icon-shuffle",
        "sys-icon-skip-back",
        "sys-icon-skip-forward",
        "sys-icon-sliders",
        "sys-icon-sparkles",
        "sys-icon-star",
        "sys-icon-sun",
        "sys-icon-trending-up",
        "sys-icon-upload",
        "sys-icon-user",
        "sys-icon-user-check",
        "sys-icon-users",
        "sys-icon-utensils",
        "sys-icon-volume",
        "sys-icon-wallet",
        "sys-icon-warning",
        "sys-icon-wind"
      ]
    },
    "CustomIcon": {
      "type": "string",
      "pattern": "^custom:[a-z0-9-]+$"
    },
    "IconValue": {
      "oneOf": [
        {
          "$ref": "#/$defs/IconToken"
        },
        {
          "$ref": "#/$defs/CustomIcon"
        }
      ]
    },
    "DynamicIconValue": {
      "oneOf": [
        {
          "$ref": "#/$defs/IconValue"
        },
        {
          "$ref": "common_types.json#/$defs/DataBinding"
        },
        {
          "$ref": "common_types.json#/$defs/FunctionCall"
        }
      ]
    }
  }
};
