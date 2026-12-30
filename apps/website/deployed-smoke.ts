import { requireDocsOrigin } from './scripts/docs-deployment';

type Environment = Readonly<Record<string, string | undefined>>;

function httpsOrigin(value?: string) {
  const origin = requireDocsOrigin(value ?? '');
  if (!origin.startsWith('https://')) throw new Error('Smoke requires HTTPS');
  return origin;
}

export function smokeDeployment(env: Environment) {
  const phase = env['WEBSITE_SMOKE_PHASE'];
  const website = httpsOrigin(env['BASE_URL']);
  const examples = httpsOrigin(env['EXAMPLES_URL']);
  if (phase === 'preview') {
    const pr = /^https:\/\/threadplane-pr-(\d+)-cacheplane\.vercel\.app$/.exec(
      website
    )?.[1];
    if (
      !pr ||
      examples !==
        'https://threadplane-examples-pr-' + pr + '-cacheplane.vercel.app'
    )
      throw new Error(
        'Expected a matching pair of Threadplane preview aliases'
      );
    if (!/^[a-f0-9]{40}$/.test(env['DOCS_DEPLOYMENT_REVISION'] ?? ''))
      throw new Error('Missing or invalid preview build revision');
    if (!env['VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET']?.trim())
      throw new Error('Missing examples preview bypass');
  } else {
    if (examples !== 'https://examples.threadplane.ai')
      throw new Error('Expected production examples');
    if (phase === 'immutable') {
      if (
        !/^https:\/\/threadplane-[a-z0-9]+-cacheplane\.vercel\.app$/.test(
          website
        )
      )
        throw new Error('Expected an immutable Threadplane deployment');
    } else if (phase !== 'production' || website !== 'https://threadplane.ai') {
      throw new Error('Unexpected smoke phase or website origin');
    }
  }

  const bypass =
    phase === 'production' ? undefined : env['VERCEL_AUTOMATION_BYPASS_SECRET'];
  if (phase !== 'production' && !bypass?.trim())
    throw new Error('Missing website preview bypass');
  return { phase, website, examples, bypass };
}

export function checkScript(
  url: string,
  website: string,
  status: number,
  mime: string
) {
  const script = new URL(url);
  if (
    script.origin === website &&
    (status !== 200 || !/javascript|ecmascript/i.test(mime))
  )
    throw new Error(
      'First-party script failed: ' + script.pathname + ' HTTP ' + status
    );
}

export function checkRuntime(
  url: string,
  examples: string,
  website: string,
  csp: string
) {
  const frame = new URL(url);
  if (
    frame.origin !== examples ||
    !/^\/langgraph\/streaming\/?$/.test(frame.pathname)
  )
    throw new Error('Unexpected streaming iframe destination');
  const ancestors = csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([name]) => name === 'frame-ancestors');
  if (
    !ancestors?.includes(website) ||
    ancestors.some((value) => value.includes('*'))
  )
    throw new Error('Invalid streaming frame-ancestors');
}

export function checkApiHeading(
  body: string,
  name: string,
  format: 'html' | 'markdown'
) {
  // Generated symbol names contain word break opportunities between capitals.
  const heading =
    format === 'html'
      ? body
          .match(/<h1\b[^>]*>(.*?)<\/h1>/s)?.[1]
          .replace(/<wbr\s*\/?>|<!-- -->/g, '')
      : body.split('\n', 1)[0];
  if (heading !== (format === 'html' ? name : '# ' + name))
    throw new Error('Wrong ' + format + ' heading for ' + name);
}
