import type { ComponentType, CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type Framework = 'angular' | 'react';

export interface Example {
  id: string;
  label: string;
  Icon: LucideIcon;
  question: string;
  reply: ReactNode | ((signal: string) => ReactNode);
  after?: ReactNode;
  initialSignal?: string;
  /** The first source is shown by default. */
  sources: (framework: Framework) => Record<string, unknown>;
  View: ComponentType<{ report: (signal: string) => void }>;
  style?: (signal: string) => CSSProperties;
}
