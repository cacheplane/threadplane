import type { NextRequest, NextResponse } from 'next/server';

// The website intentionally consumes the growth library through its internal boundary.
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  FOUNDER_APPROVE_INSTALL_TOKEN_MAX_AGE_SECONDS,
  approveContactFromInstallDigest,
  createDatabaseExecutor,
  growthStopEventKey,
  loadGrowthTokenKeyring,
  verifyGrowthActionToken,
  type ApproveContactFromInstallDigestInput,
  type ApproveContactFromInstallDigestResult,
  type EmailHmacKeyring,
  type GrowthTokenKeyring,
  type SqlExecutor,
} from '@threadplane-internal/growth';

import { loadEmailHmacKeyring } from '../../../../lib/growth/email-keyring';
import {
  escapeHtmlAttribute,
  failureResponse,
  htmlResponse,
  readFounderToken,
} from '../../_internal/growth-action';

interface FounderApproveInstallRouteDependencies {
  now: () => Date;
  loadTokenKeyring: () => GrowthTokenKeyring;
  loadEmailKeyring: () => EmailHmacKeyring;
  createDatabase: () => SqlExecutor;
  approveContactFromInstallDigest: (
    executor: SqlExecutor,
    input: ApproveContactFromInstallDigestInput
  ) => Promise<ApproveContactFromInstallDigestResult>;
}

function confirmationResponse(token: string): NextResponse {
  return htmlResponse(
    'Confirm outreach approval',
    'Submit this form to approve founder outreach for this installer.',
    `<form method="post" action="/api/growth/approve-install"><input type="hidden" name="token" value="${escapeHtmlAttribute(
      token
    )}"><button type="submit">Approve</button></form>`
  );
}

function successResponse(): NextResponse {
  return htmlResponse(
    'Outreach approved',
    'The contact is approved and will be enrolled on the next lifecycle tick.'
  );
}

function defaultDependencies(): FounderApproveInstallRouteDependencies {
  return {
    now: () => new Date(),
    loadTokenKeyring: () => loadGrowthTokenKeyring(),
    loadEmailKeyring: () => loadEmailHmacKeyring(),
    createDatabase: () => createDatabaseExecutor(),
    approveContactFromInstallDigest,
  };
}

export function createFounderApproveInstallRoute(
  overrides: Partial<FounderApproveInstallRouteDependencies> = {}
): {
  GET: (request: NextRequest) => Promise<NextResponse>;
  POST: (request: NextRequest) => Promise<NextResponse>;
} {
  const dependencies = { ...defaultDependencies(), ...overrides };

  function verify(token: string, verifiedAt = dependencies.now()) {
    try {
      return verifyGrowthActionToken(token, {
        expectedPurpose: 'founder_approve_install',
        keyring: dependencies.loadTokenKeyring(),
        now: verifiedAt,
        maxAgeSeconds: FOUNDER_APPROVE_INSTALL_TOKEN_MAX_AGE_SECONDS,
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
        const result = await dependencies.approveContactFromInstallDigest(
          executor,
          {
            installObservationId: payload.contactId,
            occurredAt: receivedAt,
            eventKey: growthStopEventKey(payload),
            keyring: dependencies.loadEmailKeyring(),
          }
        );
        return result.approved ? successResponse() : failureResponse();
      } catch {
        return failureResponse();
      } finally {
        await executor.close?.();
      }
    },
  };
}

const route = createFounderApproveInstallRoute();

export const GET = route.GET;
export const POST = route.POST;
