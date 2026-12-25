import { describe } from 'vitest';
import { parseEmailHmacKeyring as loadEmailHmacKeyring } from './email-keyring.ts';
import { checkEmailKeyring } from '../../test/email-keyring-contract.ts';

describe('shared email HMAC configuration', () => {
  checkEmailKeyring(loadEmailHmacKeyring);
});
