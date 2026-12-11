import type { StandardSchemaV1 } from '@threadplane/angular/render';

/** A client tool spec as shipped to the model / AG-UI RunAgentInput.tools. */
export interface ClientToolSpec {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}

/**
 * The two ways a schema can describe itself as JSON Schema. Zod 4.2 and later
 * has both; other validators that implement Standard JSON Schema have the
 * second.
 */
interface SelfDescribingSchema {
  readonly toJSONSchema?: () => unknown;
  readonly '~standard'?: {
    readonly jsonSchema?: {
      readonly input?: (options: { readonly target: string }) => unknown;
    };
  };
}

const UNSUPPORTED =
  'its schema cannot describe itself as JSON Schema. Use a Zod schema from ' +
  'zod 4.2 or later, or another validator that implements Standard JSON Schema.';

/**
 * Convert a tool's schema to the JSON Schema sent to the model as `parameters`.
 *
 * The schema converts itself: this module imports no validator, so the chat
 * entry point does not pull one into an application's initial load. A Zod
 * schema is asked through its own `toJSONSchema()` method (zod 4.2 and later);
 * any other validator is asked through Standard JSON Schema. A schema with
 * neither throws an error that names the tool.
 */
export function deriveJsonSchema(toolName: string, schema: StandardSchemaV1): Record<string, unknown> {
  const describing = schema as unknown as SelfDescribingSchema | null | undefined;
  const standard = describing?.['~standard']?.jsonSchema;
  let convert: (() => unknown) | undefined;
  if (typeof describing?.toJSONSchema === 'function') {
    convert = () => describing.toJSONSchema?.();
  } else if (typeof standard?.input === 'function') {
    convert = () => standard.input?.({ target: 'draft-2020-12' });
  }
  if (!convert) {
    throw new Error(`client tool "${toolName}": ${UNSUPPORTED}`);
  }

  let derived: unknown;
  try {
    derived = convert();
  } catch (err) {
    throw new Error(
      `client tool "${toolName}": could not derive a JSON Schema from its schema. ` +
        `Underlying error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (derived === null || typeof derived !== 'object') {
    throw new Error(`client tool "${toolName}": its schema did not return a JSON Schema object.`);
  }
  return derived as Record<string, unknown>;
}
