import { describe } from 'vitest';
import { loadEmailHmacKeyring } from './email-keyring.js';
// eslint-disable-next-line @nx/enforce-module-boundaries -- keep this shared test suite out of the Growth runtime exports
import { checkEmailKeyring } from '../../../libs/growth/test/email-keyring-contract.ts';

describe('lifecycle email HMAC configuration', () => {
  checkEmailKeyring(loadEmailHmacKeyring);
});
