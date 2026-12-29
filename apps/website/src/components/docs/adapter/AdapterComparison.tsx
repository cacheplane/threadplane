import type {
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react';
import {
  ArrowUpRight,
  Check,
  CircleDashed,
  GitBranch,
  History,
  Layers,
  ListOrdered,
  MessagesSquare,
  Minus,
  PlugZap,
  RotateCcw,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { AdapterName } from './AdapterGuide';

const capabilities: Record<string, LucideIcon> = {
  'Stream a reply': MessagesSquare,
  'Run browser tools': Wrench,
  'Resume an approval': ShieldCheck,
  'Restore a thread': RotateCcw,
  'List threads': Layers,
  'Edit or regenerate': GitBranch,
  'View past versions': History,
  'Rejoin a live run': PlugZap,
  'Queue a run': ListOrdered,
};

const providers: Record<string, { logo: string; example: string }> = {
  'LangGraph bridge': { logo: 'langgraph', example: 'ag-ui/guides/interrupts' },
  'AWS Strands': {
    logo: 'providers/bedrock',
    example: 'runtimes/aws-strands/overview',
  },
  'Microsoft Agent Framework': {
    logo: 'runtimes/microsoft',
    example: 'runtimes/microsoft-agent-framework/overview',
  },
  Mastra: { logo: 'runtimes/mastra', example: 'runtimes/mastra/overview' },
};

function Provider({ name }: { name: string }) {
  const { logo, example } = providers[name];
  return (
    <span className="ad-provider">
      <img src={`/logos/${logo}.svg`} width="26" height="26" alt="" />
      <span>{name}</span>
      <span className="ad-runs">
        {['Angular', 'React'].map((framework) => (
          <a
            key={framework}
            aria-label={`Run ${name} in ${framework}`}
            href={`/docs/${framework.toLowerCase()}/${example}?mode=run`}
          >
            {framework}
            <ArrowUpRight aria-hidden="true" size={13} />
          </a>
        ))}
      </span>
    </span>
  );
}

// Keep both comparisons as Markdown tables for the raw docs export.
export function AdapterTable(
  props: TableHTMLAttributes<HTMLTableElement> & { 'data-shape'?: string }
) {
  const matrix = props['data-shape'] === 'matrix';
  return (
    <div className="ad-comparison">
      <table
        {...props}
        className="ad-table"
        aria-labelledby={matrix ? 'ag-ui-providers' : 'ag-ui-vs-langgraph'}
      />
    </div>
  );
}

export function AdapterTableHead({
  children,
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th {...props} scope="col">
      {children === 'AG-UI' ? (
        <AdapterName adapter="ag-ui" />
      ) : children === 'LangGraph' ? (
        <AdapterName adapter="langgraph" />
      ) : (
        children
      )}
    </th>
  );
}

type CellProps = TdHTMLAttributes<HTMLTableCellElement> & {
  'data-label'?: string;
  'data-status'?: string;
};

export function AdapterTableCell({ children, ...props }: CellProps) {
  const label = props['data-label'];
  const status = props['data-status'];
  let content = children;
  if (typeof children === 'string') {
    if (label === 'Capability' && capabilities[children]) {
      const Icon = capabilities[children];
      content = (
        <span className="ad-feature">
          <Icon size={18} aria-hidden="true" />
          {children}
        </span>
      );
    } else if (label === 'Provider' && providers[children]) {
      content = <Provider name={children} />;
    } else if (status === 'yes' || status === 'partial') {
      const detail = children.match(/\((.+)\)$/)?.[1];
      content = (
        <>
          <span className="sr-only">
            {status === 'partial' ? 'Partial' : 'Yes'}
            {detail && ', '}
          </span>
          {status === 'partial' ? (
            <span className="ad-partial">
              <CircleDashed size={16} aria-hidden="true" />
              {detail}
            </span>
          ) : !detail ? (
            <Check className="ad-check" size={24} aria-hidden="true" />
          ) : label === 'Interrupts' ? (
            <span className="ad-transports">
              {detail.split(' / ').map((mode) => (
                <code key={mode}>{mode}</code>
              ))}
            </span>
          ) : (
            detail
          )}
        </>
      );
    } else if (children === 'No') {
      content = (
        <>
          <Minus size={18} aria-hidden="true" />
          <span className="sr-only">Unsupported</span>
        </>
      );
    }
  }
  return (
    <td {...props}>
      <span className="ad-value">{content}</span>
    </td>
  );
}
