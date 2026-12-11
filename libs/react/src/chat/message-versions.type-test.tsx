import { MessageVersions, type MessageVersionsProps } from './index.js';
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B
  ? 1
  : 2
  ? true
  : false;
type Assert<T extends true> = T;
export type VersionsContract = Assert<
  Equal<
    MessageVersionsProps,
    {
      readonly index: number;
      readonly count: number;
      readonly disabled?: boolean;
      readonly onSelect: (index: number) => void;
      readonly className?: string;
    }
  >
>;
<MessageVersions index={0} count={2} onSelect={(index) => void index} />;
<MessageVersions
  index={1}
  count={3}
  disabled
  onSelect={(index) => void index}
/>;
// @ts-expect-error The switcher needs the count.
<MessageVersions index={0} onSelect={() => undefined} />;
