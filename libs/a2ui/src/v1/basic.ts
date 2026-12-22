// Copyright 2024 Google LLC. Apache-2.0. See NOTICE.md.
// Derived from schemas/v1/catalog.json, omitting descriptions and all functions except length.
// Loading the upstream TextApi barrel would pull in the Lit component set.
export const basicDefinitions = {
  // The core 0.18 implementation accepts arrays, but its static schema
  // predates the Basic catalog's ChoicePicker change.
  functions: {
    length: {
      type: 'object',
      returnType: 'validationResult',
      properties: {
        '@call': { const: 'length' },
        args: {
          type: 'object',
          properties: {
            value: {
              oneOf: [
                { type: 'string' },
                { type: 'array' },
                { $ref: 'common_types.json#/$defs/DataBinding' },
                { $ref: 'common_types.json#/$defs/FunctionCall' },
              ],
            },
            min: { type: 'integer', minimum: 0 },
            max: { type: 'integer', minimum: 0 },
          },
          required: ['value'],
          anyOf: [{ required: ['min'] }, { required: ['max'] }],
          unevaluatedProperties: false,
        },
      },
      required: ['@call', 'args'],
    },
  },
  components: {
    Text: {
      type: 'object',
      properties: {
        component: {
          const: 'Text',
        },
        text: {
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        variant: {
          type: 'string',
          enum: ['caption', 'body'],
          default: 'body',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'text'],
    },
    Image: {
      type: 'object',
      properties: {
        component: {
          const: 'Image',
        },
        url: {
          'x-a2ui-url-context': 'media',
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        description: {
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        fit: {
          type: 'string',
          enum: ['contain', 'cover', 'fill', 'none', 'scaleDown'],
          default: 'fill',
        },
        variant: {
          type: 'string',
          enum: [
            'icon',
            'avatar',
            'smallFeature',
            'mediumFeature',
            'largeFeature',
            'header',
          ],
          default: 'mediumFeature',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'url'],
    },
    Icon: {
      type: 'object',
      properties: {
        component: {
          const: 'Icon',
        },
        name: {
          oneOf: [
            {
              type: 'string',
              enum: [
                'accountCircle',
                'add',
                'arrowBack',
                'arrowForward',
                'attachFile',
                'calendarToday',
                'call',
                'camera',
                'check',
                'close',
                'delete',
                'download',
                'edit',
                'event',
                'error',
                'fastForward',
                'favorite',
                'favoriteOff',
                'folder',
                'help',
                'home',
                'info',
                'locationOn',
                'lock',
                'lockOpen',
                'mail',
                'menu',
                'moreVert',
                'moreHoriz',
                'notificationsOff',
                'notifications',
                'pause',
                'payment',
                'person',
                'phone',
                'photo',
                'play',
                'print',
                'refresh',
                'rewind',
                'search',
                'send',
                'settings',
                'share',
                'shoppingCart',
                'skipNext',
                'skipPrevious',
                'star',
                'starHalf',
                'starOff',
                'stop',
                'upload',
                'visibility',
                'visibilityOff',
                'volumeDown',
                'volumeMute',
                'volumeOff',
                'volumeUp',
                'warning',
              ],
            },
            {
              type: 'object',
              properties: {
                svgPath: {
                  $ref: 'common_types.json#/$defs/DynamicString',
                },
              },
              required: ['svgPath'],
              additionalProperties: false,
            },
            {
              $ref: 'common_types.json#/$defs/DataBinding',
            },
          ],
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'name'],
    },
    Video: {
      type: 'object',
      properties: {
        component: {
          const: 'Video',
        },
        url: {
          'x-a2ui-url-context': 'media',
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        posterUrl: {
          'x-a2ui-url-context': 'media',
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'url'],
    },
    AudioPlayer: {
      type: 'object',
      properties: {
        component: {
          const: 'AudioPlayer',
        },
        url: {
          'x-a2ui-url-context': 'media',
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        description: {
          $ref: 'common_types.json#/$defs/DynamicString',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'url'],
    },
    Row: {
      type: 'object',
      properties: {
        component: {
          const: 'Row',
        },
        children: {
          $ref: 'common_types.json#/$defs/ChildList',
        },
        justify: {
          type: 'string',
          enum: [
            'center',
            'end',
            'spaceAround',
            'spaceBetween',
            'spaceEvenly',
            'start',
            'stretch',
          ],
          default: 'start',
        },
        align: {
          type: 'string',
          enum: ['start', 'center', 'end', 'stretch'],
          default: 'stretch',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'children'],
    },
    Column: {
      type: 'object',
      properties: {
        component: {
          const: 'Column',
        },
        children: {
          $ref: 'common_types.json#/$defs/ChildList',
        },
        justify: {
          type: 'string',
          enum: [
            'start',
            'center',
            'end',
            'spaceBetween',
            'spaceAround',
            'spaceEvenly',
            'stretch',
          ],
          default: 'start',
        },
        align: {
          type: 'string',
          enum: ['center', 'end', 'start', 'stretch'],
          default: 'stretch',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'children'],
    },
    List: {
      type: 'object',
      properties: {
        component: {
          const: 'List',
        },
        children: {
          $ref: 'common_types.json#/$defs/ChildList',
        },
        direction: {
          type: 'string',
          enum: ['vertical', 'horizontal'],
          default: 'vertical',
        },
        align: {
          type: 'string',
          enum: ['start', 'center', 'end', 'stretch'],
          default: 'stretch',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'children'],
    },
    Card: {
      type: 'object',
      properties: {
        component: {
          const: 'Card',
        },
        child: {
          $ref: 'common_types.json#/$defs/Child',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'child'],
    },
    Tabs: {
      type: 'object',
      properties: {
        component: {
          const: 'Tabs',
        },
        tabs: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              title: {
                $ref: 'common_types.json#/$defs/DynamicString',
              },
              child: {
                $ref: 'common_types.json#/$defs/Child',
              },
            },
            required: ['title', 'child'],
            additionalProperties: false,
          },
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'tabs'],
    },
    Modal: {
      type: 'object',
      properties: {
        component: {
          const: 'Modal',
        },
        trigger: {
          $ref: 'common_types.json#/$defs/Child',
        },
        content: {
          $ref: 'common_types.json#/$defs/Child',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component', 'trigger', 'content'],
    },
    Divider: {
      type: 'object',
      properties: {
        component: {
          const: 'Divider',
        },
        axis: {
          type: 'string',
          enum: ['horizontal', 'vertical'],
          default: 'horizontal',
        },
        weight: {
          $ref: '#/$defs/Weight',
        },
      },
      required: ['component'],
    },
    Button: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'Button',
            },
            child: {
              $ref: 'common_types.json#/$defs/Child',
            },
            variant: {
              type: 'string',
              enum: ['default', 'primary', 'borderless'],
              default: 'default',
            },
            action: {
              $ref: 'common_types.json#/$defs/Action',
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'child', 'action'],
        },
      ],
    },
    TextField: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'TextField',
            },
            label: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            value: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            placeholder: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            variant: {
              type: 'string',
              enum: ['longText', 'number', 'shortText', 'obscured'],
              default: 'shortText',
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'label', 'value'],
        },
      ],
    },
    CheckBox: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'CheckBox',
            },
            label: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            value: {
              $ref: 'common_types.json#/$defs/DynamicBoolean',
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'label', 'value'],
        },
      ],
    },
    ChoicePicker: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'ChoicePicker',
            },
            label: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            variant: {
              type: 'string',
              enum: ['multipleSelection', 'mutuallyExclusive'],
              default: 'mutuallyExclusive',
            },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: {
                    $ref: 'common_types.json#/$defs/DynamicString',
                  },
                  value: {
                    type: 'string',
                  },
                },
                required: ['label', 'value'],
                additionalProperties: false,
              },
            },
            value: {
              $ref: 'common_types.json#/$defs/DynamicStringList',
            },
            displayStyle: {
              type: 'string',
              enum: ['checkbox', 'chips'],
              default: 'checkbox',
            },
            filterable: {
              type: 'boolean',
              default: false,
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'options', 'value'],
        },
      ],
    },
    Slider: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'Slider',
            },
            label: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            min: {
              type: 'number',
              default: 0,
            },
            max: {
              type: 'number',
            },
            value: {
              $ref: 'common_types.json#/$defs/DynamicNumber',
            },
            steps: {
              type: 'integer',
              minimum: 1,
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'value', 'max'],
        },
      ],
    },
    DateTimeInput: {
      type: 'object',
      allOf: [
        {
          $ref: 'common_types.json#/$defs/Checkable',
        },
        {
          type: 'object',
          properties: {
            component: {
              const: 'DateTimeInput',
            },
            value: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            enableDate: {
              type: 'boolean',
              default: false,
            },
            enableTime: {
              type: 'boolean',
              default: false,
            },
            min: {
              allOf: [
                {
                  $ref: 'common_types.json#/$defs/DynamicString',
                },
                {
                  if: {
                    type: 'string',
                  },
                  then: {
                    oneOf: [
                      {
                        format: 'date',
                      },
                      {
                        format: 'time',
                      },
                      {
                        format: 'date-time',
                      },
                    ],
                  },
                },
              ],
            },
            max: {
              allOf: [
                {
                  $ref: 'common_types.json#/$defs/DynamicString',
                },
                {
                  if: {
                    type: 'string',
                  },
                  then: {
                    oneOf: [
                      {
                        format: 'date',
                      },
                      {
                        format: 'time',
                      },
                      {
                        format: 'date-time',
                      },
                    ],
                  },
                },
              ],
            },
            label: {
              $ref: 'common_types.json#/$defs/DynamicString',
            },
            weight: {
              $ref: '#/$defs/Weight',
            },
          },
          required: ['component', 'value'],
        },
      ],
    },
  },
  $defs: {
    anyComponent: {
      oneOf: [
        {
          $ref: '#/components/Text',
        },
        {
          $ref: '#/components/Image',
        },
        {
          $ref: '#/components/Icon',
        },
        {
          $ref: '#/components/Video',
        },
        {
          $ref: '#/components/AudioPlayer',
        },
        {
          $ref: '#/components/Row',
        },
        {
          $ref: '#/components/Column',
        },
        {
          $ref: '#/components/List',
        },
        {
          $ref: '#/components/Card',
        },
        {
          $ref: '#/components/Tabs',
        },
        {
          $ref: '#/components/Modal',
        },
        {
          $ref: '#/components/Divider',
        },
        {
          $ref: '#/components/Button',
        },
        {
          $ref: '#/components/TextField',
        },
        {
          $ref: '#/components/CheckBox',
        },
        {
          $ref: '#/components/ChoicePicker',
        },
        {
          $ref: '#/components/Slider',
        },
        {
          $ref: '#/components/DateTimeInput',
        },
      ],
      discriminator: {
        propertyName: 'component',
      },
    },
    anyFunction: {
      oneOf: [
        {
          $ref: '#/functions/required',
        },
        {
          $ref: '#/functions/regex',
        },
        {
          $ref: '#/functions/length',
        },
        {
          $ref: '#/functions/numeric',
        },
        {
          $ref: '#/functions/email',
        },
        {
          $ref: '#/functions/formatString',
        },
        {
          $ref: '#/functions/formatNumber',
        },
        {
          $ref: '#/functions/formatCurrency',
        },
        {
          $ref: '#/functions/formatDate',
        },
        {
          $ref: '#/functions/pluralize',
        },
        {
          $ref: '#/functions/openUrl',
        },
        {
          $ref: '#/functions/and',
        },
        {
          $ref: '#/functions/or',
        },
        {
          $ref: '#/functions/not',
        },
      ],
    },
    Weight: {
      type: 'number',
    },
  },
};
