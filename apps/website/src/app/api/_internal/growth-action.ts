import { NextResponse } from 'next/server';

import { readBoundedBody } from './read-bounded-body';

export const MAX_REQUEST_BODY_LENGTH = 2_048;
export const FAILURE_BODY = 'Unable to process this request.';

export function escapeHtmlAttribute(value: string): string {
  return value.replace(/[&<>"'`]/gu, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return '&#96;';
    }
  });
}

export function htmlResponse(
  title: string,
  message: string,
  form = ''
): NextResponse {
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p>${form}</main></body></html>`,
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
      },
    }
  );
}

export function failureResponse(): NextResponse {
  return new NextResponse(FAILURE_BODY, {
    status: 400,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

export async function readFounderToken(
  request: Request
): Promise<string | null> {
  if ([...new URL(request.url).searchParams].length > 0) return null;
  const contentType = request.headers.get('content-type');
  if (
    contentType?.split(';', 1)[0]?.trim().toLowerCase() !==
    'application/x-www-form-urlencoded'
  ) {
    return null;
  }

  let bodyText: string;
  try {
    const boundedBody = await readBoundedBody(request, MAX_REQUEST_BODY_LENGTH);
    if (boundedBody === null) return null;
    bodyText = boundedBody;
  } catch {
    return null;
  }
  if (bodyText.length === 0) {
    return null;
  }
  const entries = [...new URLSearchParams(bodyText).entries()];
  const token = entries[0]?.[1].trim() ?? '';
  return entries.length === 1 && entries[0]?.[0] === 'token' && token.length > 0
    ? token
    : null;
}
