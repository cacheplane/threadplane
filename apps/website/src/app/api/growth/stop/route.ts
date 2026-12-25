import type { NextRequest, NextResponse } from 'next/server';

// The website intentionally consumes the growth library through its internal boundary.
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  FOUNDER_STOP_TOKEN_MAX_AGE_SECONDS,
  createDatabaseExecutor,
  growthStopEventKey,
  loadGrowthTokenKeyring,
  stopContact,
  verifyGrowthActionToken,
  type GrowthTokenKeyring,
  type SqlExecutor,
  type StopContactInput,
  type StopContactResult,
} from '@threadplane-internal/growth';

import {
  escapeHtmlAttribute,
  failureResponse,
  htmlResponse,
  readFounderToken,
} from '../../_internal/growth-action';

const POLICY_VERSION = 'growth-lifecycle-v1';

interface FounderStopRouteDependencies {
  now: () => Date;
  loadTokenKeyring: () => GrowthTokenKeyring;
  createDatabase: () => SqlExecutor;
  stopContact: (
    executor: SqlExecutor,
    input: StopContactInput
  ) => Promise<Pick<StopContactResult, 'applied' | 'effective'>>;
}

function confirmationResponse(token: string): NextResponse {
  return htmlResponse(
    'Confirm contact stop',
    'Submit this form to stop automated contact.',
    `<form method="post" action="/api/growth/stop"><input type="hidden" name="token" value="${escapeHtmlAttribute(
      token
    )}"><button type="submit">Confirm</button></form>`
  );
}

function successResponse(): NextResponse {
  return htmlResponse('Contact stop recorded', 'The request was recorded.');
}

function defaultDependencies(): FounderStopRouteDependencies {
  return {
    now: () => new Date(),
    loadTokenKeyring: () => loadGrowthTokenKeyring(),
    createDatabase: () => createDatabaseExecutor(),
    stopContact,
  };
}

export function createFounderStopRoute(
  overrides: Partial<FounderStopRouteDependencies> = {}
): {
  GET: (request: NextRequest) => Promise<NextResponse>;
  POST: (request: NextRequest) => Promise<NextResponse>;
} {
  const dependencies = { ...defaultDependencies(), ...overrides };

  function verify(token: string, verifiedAt = dependencies.now()) {
    try {
      return verifyGrowthActionToken(token, {
        expectedPurpose: 'founder_stop',
        keyring: dependencies.loadTokenKeyring(),
        now: verifiedAt,
        maxAgeSeconds: FOUNDER_STOP_TOKEN_MAX_AGE_SECONDS,
      });
    } catch {
      return null;
    }
  }

  return {
    async GET(request) {
      const token = new URL(request.url).searchParams.get('token')?.trim();
      if (!token) return failureResponse();
      return verify(token) ? confirmationResponse(token) : failureResponse();
    },

    async POST(request) {
      const receivedAt = dependencies.now();
      const token = await readFounderToken(request);
      if (!token) return failureResponse();
      const payload = verify(token, receivedAt);
      if (!payload) return failureResponse();

      const executor = dependencies.createDatabase();
      try {
        await dependencies.stopContact(executor, {
          contactId: payload.contactId,
          reason: 'manual_suppression',
          eventKey: growthStopEventKey(payload),
          occurredAt: receivedAt,
          source: 'signed_founder_stop',
          provenance: {
            actor: 'founder',
            kind: 'founder_action',
            policyVersion: POLICY_VERSION,
          },
        });
        return successResponse();
      } catch {
        return failureResponse();
      } finally {
        await executor.close?.();
      }
    },
  };
}

const route = createFounderStopRoute();

export const GET = route.GET;
export const POST = route.POST;
