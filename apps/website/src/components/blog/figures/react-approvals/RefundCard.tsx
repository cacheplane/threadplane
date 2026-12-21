import type { ReactNode } from 'react';
import { refundScenario as s } from './scenario';

/**
 * The example's refund card, drawn as markup: its title, the three fields the
 * pause carries, and whatever the figure puts under them.
 */
export function RefundCard({ children, footer }: { children?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="blog-refund-card">
      <p className="blog-refund-title">{s.card.title}</p>
      <dl className="blog-refund-fields">
        <div>
          <dt>Customer</dt>
          <dd>{s.card.customer}</dd>
        </div>
        <div>
          <dt>Amount</dt>
          <dd>{s.card.amount}</dd>
        </div>
        <div>
          <dt>Reason</dt>
          <dd>{s.card.reason}</dd>
        </div>
      </dl>
      {children}
      {footer ? <p className="blog-refund-footer">{footer}</p> : null}
    </div>
  );
}
