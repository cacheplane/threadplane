// AWS Signature Version 4 for one JSON POST, with no dependencies.
// It signs exactly the headers it is given plus `host` and `x-amz-date`
// (and `x-amz-security-token` for temporary credentials).
import { createHash, createHmac } from 'node:crypto';

const sha256Hex = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();

/** RFC 3986 encoding, as SigV4 requires for each path segment and query value. */
const encodeRfc3986 = (value) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * @param {object} request
 * @param {URL} request.url
 * @param {string} request.method
 * @param {Record<string, string>} request.headers
 * @param {string} request.body
 * @param {{ accessKeyId: string, secretAccessKey: string, sessionToken?: string }} credentials
 * @param {{ region: string, service: string, now?: Date }} scope
 * @returns {Record<string, string>} the headers to send, including `authorization`
 */
export function signRequest({ url, method, headers, body }, credentials, { region, service, now = new Date() }) {
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amzDate.slice(0, 8);

  const toSign = { ...lowerCaseKeys(headers), host: url.host, 'x-amz-date': amzDate };
  if (credentials.sessionToken) toSign['x-amz-security-token'] = credentials.sessionToken;

  const names = Object.keys(toSign).sort();
  const canonicalHeaders = names.map((name) => `${name}:${String(toSign[name]).trim().replace(/\s+/g, ' ')}\n`).join('');
  const signedHeaders = names.join(';');

  // SigV4 encodes each segment of the path as it is sent. The runtime ARN is
  // already percent-encoded in the URL, so its "%3A" is signed as "%253A".
  const canonicalPath = url.pathname
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
  const canonicalQuery = [...url.searchParams.entries()]
    .map(([key, value]) => [encodeRfc3986(key), encodeRfc3986(value)])
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  const canonicalRequest = [method, canonicalPath, canonicalQuery, canonicalHeaders, signedHeaders, sha256Hex(body)].join('\n');
  const credentialScope = `${date}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, date), region), service), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  return {
    ...toSign,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function lowerCaseKeys(headers) {
  return Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
}
