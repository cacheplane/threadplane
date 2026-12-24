import { Fragment } from 'react';
import Link from 'next/link';
import {
  apiMemberAnchor,
  apiDeclarationTokens,
  apiSummary,
  type ApiEntrypoint,
  type ApiMember,
  type ApiSymbol,
  type ApiTokenRange,
} from '../../../lib/api-reference-model';
import { apiImport } from '../../../lib/api-reference';
import {
  apiDeclarationCollapses,
  apiDeclarationLines,
  apiDeclarationSections,
  apiMemberGroups,
  apiMemberHeading,
  apiSectionPrefix,
  type ApiDeclarationSectionKey,
} from '../../../lib/api-reference-outline';
import { ApiCode } from './ApiCode';
import { ApiMarkdown } from './ApiMarkdown';

function TypeExcerpt({
  member,
  range,
}: {
  member: ApiMember;
  range?: ApiTokenRange;
}) {
  if (!range) return null;
  const tokens = member.excerptTokens.slice(range.startIndex, range.endIndex);
  return (
    <code>
      {tokens.map((token, index) =>
        token.href ? (
          <Link key={index} href={token.href}>
            {token.text}
          </Link>
        ) : (
          token.text
        )
      )}
    </code>
  );
}

/**
 * The full text of a long class or interface repeats the members documented
 * below it, so the page opens on the head line. The rest stays in the HTML,
 * behind a native disclosure, for search and for find-in-page.
 */
function DeclarationCode({ member }: { member: ApiMember }) {
  const tokens = apiDeclarationTokens(member);
  if (!apiDeclarationCollapses(member)) return <ApiCode tokens={tokens} />;
  const lines = apiDeclarationLines(member);
  const head = member.excerptTokens.map((token) => token.text).join('');
  return (
    <div className="api-reference-declaration-code">
      <div className="api-reference-declaration-short">
        <ApiCode
          copy={false}
          tokens={[
            ...member.excerptTokens,
            // Some head lines already end in a space.
            {
              kind: 'Content',
              text: `${/\s$/u.test(head) ? '' : ' '}{ … }`,
            },
          ]}
        />
      </div>
      <details className="api-reference-declaration-full">
        <summary>
          <span data-when="closed">Show full declaration</span>
          <span data-when="open">Hide full declaration</span>
          <span className="api-reference-muted"> · {lines} lines</span>
        </summary>
        <ApiCode tokens={tokens} />
      </details>
    </div>
  );
}

async function Declaration({
  member,
  index,
  heading,
  nested = false,
  pageSummary,
  prefix = '',
}: {
  member: ApiMember;
  index: number;
  heading: string;
  nested?: boolean;
  pageSummary?: string;
  /** Qualifies section ids when the symbol has several declarations. */
  prefix?: string;
}) {
  const docs = member.docs;
  const Heading = nested ? 'h3' : 'h2';
  // A member's own sections sit one level under its name.
  const SubHeading = nested ? 'h4' : 'h3';
  // Only a top-level declaration's sections are outline targets.
  const sections = new Map(
    nested
      ? []
      : apiDeclarationSections(member, prefix).map((section) => [
          section.key,
          section.id,
        ])
  );
  const section = (key: ApiDeclarationSectionKey) => ({
    id: sections.get(key),
  });
  const declaration = (
    <section
      key={`${member.canonicalReference}-${index}`}
      className="api-reference-declaration"
      id={apiMemberAnchor(member, index)}
    >
      <Heading>{heading}</Heading>
      {docs.summary && (nested || docs.summary !== pageSummary) ? (
        <ApiMarkdown source={docs.summary} />
      ) : null}
      {docs.deprecated ? (
        <div className="api-reference-notice">
          <strong>Deprecated</strong>
          <ApiMarkdown source={docs.deprecated} />
        </div>
      ) : null}
      <DeclarationCode member={member} />
      {member.angular ? (
        <section
          {...section('template-api')}
          className="api-reference-bindings"
        >
          <SubHeading>Angular template API</SubHeading>
          <p>
            Selector: <code>{member.angular.selector}</code>
          </p>
          {(['inputs', 'outputs'] as const).map((kind) =>
            member.angular?.[kind].length ? (
              <div key={kind}>
                <h4>{kind === 'inputs' ? 'Inputs' : 'Outputs'}</h4>
                <dl>
                  {member.angular[kind].map((binding) => (
                    <div key={binding.name}>
                      <dt>
                        <code>{binding.alias}</code>
                        {binding.required ? ' · required' : ''}
                      </dt>
                      <dd>
                        <code>{binding.type}</code>
                        {binding.alias !== binding.name ? (
                          <span>
                            {' '}
                            Property: <code>{binding.name}</code>
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null
          )}
        </section>
      ) : null}
      {member.typeParameters?.length ? (
        <section {...section('type-parameters')}>
          <SubHeading>Type parameters</SubHeading>
          <dl>
            {member.typeParameters.map((parameter) => (
              <div key={parameter.typeParameterName}>
                <dt>
                  <code>{parameter.typeParameterName}</code>
                </dt>
                <dd>
                  <TypeExcerpt
                    member={member}
                    range={parameter.constraintTokenRange}
                  />
                  {parameter.defaultTypeTokenRange.endIndex >
                  parameter.defaultTypeTokenRange.startIndex ? (
                    <>
                      {' '}
                      Default:{' '}
                      <TypeExcerpt
                        member={member}
                        range={parameter.defaultTypeTokenRange}
                      />
                    </>
                  ) : null}
                  <ApiMarkdown
                    source={
                      docs.typeParams.find(
                        (item) => item.name === parameter.typeParameterName
                      )?.description ?? ''
                    }
                  />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {member.parameters?.length ? (
        <section {...section('parameters')}>
          <SubHeading>Parameters</SubHeading>
          <dl>
            {member.parameters.map((parameter) => (
              <div key={parameter.parameterName}>
                <dt>
                  <code>{parameter.parameterName}</code>
                  {parameter.isOptional ? ' · optional' : ' · required'}
                </dt>
                <dd>
                  <TypeExcerpt
                    member={member}
                    range={parameter.parameterTypeTokenRange}
                  />
                  <ApiMarkdown
                    source={
                      docs.params.find(
                        (item) => item.name === parameter.parameterName
                      )?.description ?? ''
                    }
                  />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {member.returnTypeTokenRange || docs.returns ? (
        <section {...section('returns')}>
          <SubHeading>Returns</SubHeading>
          <TypeExcerpt member={member} range={member.returnTypeTokenRange} />
          <ApiMarkdown source={docs.returns} />
        </section>
      ) : null}
      {docs.remarks ? (
        <section {...section('remarks')}>
          <SubHeading>Remarks</SubHeading>
          <ApiMarkdown source={docs.remarks} />
        </section>
      ) : null}
      {docs.examples.length ? (
        <section {...section('examples')}>
          <SubHeading>Examples</SubHeading>
          {docs.examples.map((example, exampleIndex) => (
            <ApiMarkdown key={exampleIndex} source={example} />
          ))}
        </section>
      ) : null}
      {docs.see.length ? (
        <section {...section('see-also')}>
          <SubHeading>See also</SubHeading>
          {docs.see.map((see, seeIndex) => (
            <ApiMarkdown key={seeIndex} source={see} />
          ))}
        </section>
      ) : null}
    </section>
  );
  if (!member.members.length) return declaration;
  // Members are documented beside the declaration, not inside it: each kind is
  // a section of the page in its own right.
  return (
    <Fragment key={`${member.canonicalReference}-${index}`}>
      {declaration}
      {await Promise.all(
        apiMemberGroups(member, prefix).map(async (group) => (
          <section
            key={group.id}
            id={group.id}
            className="api-reference-members"
          >
            <h2>{group.title}</h2>
            {await Promise.all(
              group.members.map(({ member: child, index: childIndex }) =>
                Declaration({
                  member: child,
                  index: childIndex,
                  heading: apiMemberHeading(child, member.members, member),
                  nested: true,
                })
              )
            )}
          </section>
        ))
      )}
    </Fragment>
  );
}

/** Full symbol detail, preserving every extracted public declaration/overload. */
export async function ApiSymbolView({
  symbol,
  entrypoint,
}: {
  symbol: ApiSymbol;
  entrypoint: ApiEntrypoint;
}) {
  const summary = apiSummary(symbol.declarations);
  return (
    <article className="api-reference-detail">
      <div className="api-reference-meta">
        <Link href={`/docs/api/${entrypoint.id}`}>{entrypoint.importPath}</Link>
        <span className="api-reference-meta-end">
          <span className="api-reference-badge">{symbol.kind}</span>
          <span className="api-reference-version">v{entrypoint.version}</span>
        </span>
      </div>
      <h1>
        {symbol.name.split(/(?=[A-Z][a-z])/).map((part, index) => (
          <Fragment key={index}>
            {index > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
      </h1>
      {entrypoint.status === 'development' ? (
        <div className="api-reference-notice">
          <strong>Unpublished development API.</strong> This package is under
          development and is not available as a published release.
        </div>
      ) : null}
      {summary ? (
        <ApiMarkdown source={summary} />
      ) : (
        <p className="api-reference-muted">
          This export has no source documentation yet. Its declaration is shown
          below.
        </p>
      )}
      <div className="api-reference-import">
        <ApiCode
          tokens={[{ kind: 'Content', text: apiImport(symbol, entrypoint) }]}
        />
      </div>
      {await Promise.all(
        symbol.declarations.map((member, index) =>
          Declaration({
            member,
            index,
            heading: apiMemberHeading(member, symbol.declarations),
            pageSummary: summary,
            prefix: apiSectionPrefix(symbol, index),
          })
        )
      )}
    </article>
  );
}
