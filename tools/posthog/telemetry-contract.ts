export const TELEMETRY_FORBIDDEN_PROPERTIES = [
  'apiUrl',
  'assistantId',
  'error',
  'errorMessage',
  'messages',
  'prompt',
  'query',
  'threadId',
] as const;

export const THREADPLANE_RUNTIME_EVENTS = [
  'tplane:runtime_instance_created',
  'tplane:runtime_request_created',
  'tplane:stream_started',
  'tplane:stream_ended',
  'tplane:stream_errored',
] as const;

export const WEB_VITAL_PROPERTIES = [
  '$web_vitals_LCP_value',
  '$web_vitals_INP_value',
  '$web_vitals_CLS_value',
] as const;

type TelemetryEventContract = {
  requiredProperties: readonly string[];
  allowedProperties: readonly string[];
  allowedBreakdowns: readonly string[];
};

const runtimeProperties = [
  'angularVersion',
  'durationMs',
  'errorClass',
  'model',
  'provider',
  'requestType',
  'sample_weight',
  'surface',
  'transport',
] as const;

const ctaProperties = [
  'adapter',
  'cta_id',
  'cta_text',
  'destination_url',
  'framework',
  'source_page',
  'source_section',
  'surface',
  'track',
] as const;

const copySuccess: TelemetryEventContract = {
  requiredProperties: ['surface', 'cta_id'],
  allowedProperties: ['surface', 'cta_id', 'source_page'],
  allowedBreakdowns: ['surface', 'cta_id', 'source_page'],
};

const cockpitShellProperties = [
  'capability',
  'category',
  'file_path',
  'from_capability',
  'from_mode',
  'source_page',
  'surface',
  'to_mode',
] as const;

const contracts: Record<string, TelemetryEventContract> =
  {
    $pageview: {
      requiredProperties: [],
      allowedProperties: ['$pathname', '$referring_domain', 'title'],
      allowedBreakdowns: ['$pathname', '$referring_domain'],
    },
    $pageleave: {
      requiredProperties: [],
      allowedProperties: ['$pathname', 'title'],
      allowedBreakdowns: ['$pathname'],
    },
    $web_vitals: {
      // A single event can carry any subset of the browser's measurements.
      requiredProperties: [],
      allowedProperties: WEB_VITAL_PROPERTIES,
      allowedBreakdowns: [],
    },
    'marketing:engaged_time': {
      requiredProperties: ['engaged_seconds'],
      allowedProperties: ['engaged_seconds', 'source_page'],
      allowedBreakdowns: ['engaged_seconds', 'source_page'],
    },
    'cockpit:activation_complete': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'cockpit:chat_first_message': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'cockpit:code_copied': {
      requiredProperties: ['capability'],
      allowedProperties: cockpitShellProperties,
      allowedBreakdowns: ['capability', 'surface'],
    },
    'cockpit:generative_component_rendered': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'cockpit:interrupt_handled': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'cockpit:mode_switched': {
      requiredProperties: ['capability'],
      allowedProperties: cockpitShellProperties,
      allowedBreakdowns: ['capability', 'from_mode', 'to_mode'],
    },
    'cockpit:recipe_opened': {
      requiredProperties: ['capability'],
      allowedProperties: cockpitShellProperties,
      allowedBreakdowns: ['capability', 'category', 'from_capability'],
    },
    'cockpit:thread_persisted': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'cockpit:transport_connected': {
      requiredProperties: ['capability'],
      allowedProperties: ['capability'],
      allowedBreakdowns: ['capability'],
    },
    'marketing:cta_click': {
      requiredProperties: ['cta_id'],
      allowedProperties: ctaProperties,
      allowedBreakdowns: [
        'cta_id',
        'source_page',
        'source_section',
        'surface',
        'track',
      ],
    },
    'marketing:install_command_copied': {
      ...copySuccess,
      allowedProperties: [...copySuccess.allowedProperties, 'adapter', 'framework'],
      allowedBreakdowns: [...copySuccess.allowedBreakdowns, 'adapter', 'framework'],
    },
    'docs:code_copied': copySuccess,
    'docs:prompt_copied': copySuccess,
    'blog:code_copied': copySuccess,
    'marketing:lead_form_success': {
      requiredProperties: [],
      allowedProperties: [...ctaProperties, 'entry_point'],
      allowedBreakdowns: ['surface', 'source_page'],
    },
    'marketing:whitepaper_signup_success': {
      requiredProperties: [],
      allowedProperties: [...ctaProperties, 'paper'],
      allowedBreakdowns: ['surface', 'source_page', 'paper'],
    },
    'marketing:newsletter_signup_success': {
      requiredProperties: [],
      allowedProperties: ctaProperties,
      allowedBreakdowns: ['surface', 'source_page'],
    },
    'docs:workspace_navigation': {
      requiredProperties: ['capability'],
      allowedProperties: cockpitShellProperties,
      allowedBreakdowns: ['capability', 'category'],
    },
    'docs:workspace_mode_switched': {
      requiredProperties: ['capability'],
      allowedProperties: cockpitShellProperties,
      allowedBreakdowns: ['capability', 'from_mode', 'to_mode'],
    },
    'tplane:browser_chat_init': {
      requiredProperties: ['surface'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: ['surface'],
    },
    'tplane:browser_provided': {
      requiredProperties: [],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: ['surface'],
    },
    'tplane:runtime_instance_created': {
      requiredProperties: ['transport'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: [
        'model',
        'provider',
        'requestType',
        'surface',
        'transport',
      ],
    },
    'tplane:runtime_request_created': {
      requiredProperties: ['transport'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: [
        'model',
        'provider',
        'requestType',
        'surface',
        'transport',
      ],
    },
    'tplane:stream_started': {
      requiredProperties: ['transport'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: [
        'model',
        'provider',
        'requestType',
        'surface',
        'transport',
      ],
    },
    'tplane:stream_ended': {
      requiredProperties: ['transport'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: [
        'model',
        'provider',
        'requestType',
        'surface',
        'transport',
      ],
    },
    'tplane:stream_errored': {
      requiredProperties: ['transport'],
      allowedProperties: runtimeProperties,
      allowedBreakdowns: [
        'errorClass',
        'model',
        'provider',
        'requestType',
        'surface',
        'transport',
      ],
    },
  };

// Older website events lack these dimensions. Keep them optional during rollout.
const websiteContext = ['project', 'environment', 'schema_version'];
export const TELEMETRY_EVENT_CONTRACT: Record<string, TelemetryEventContract> = Object.fromEntries(
  Object.entries(contracts).map(([name, contract]) => [
    name,
    /^(\$(pageview|pageleave|web_vitals)$|marketing:|docs:|blog:)/.test(name)
      ? {
          ...contract,
          allowedProperties: [...contract.allowedProperties, ...websiteContext],
          allowedBreakdowns: [...contract.allowedBreakdowns, ...websiteContext],
        }
      : contract,
  ])
);
