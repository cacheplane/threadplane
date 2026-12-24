import { expectTypeOf } from 'vitest';
import type { Theme } from './src/index';

expectTypeOf<Theme>().toEqualTypeOf<'light' | 'dark'>();
