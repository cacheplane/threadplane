'use client';

import { useState, type CSSProperties } from 'react';
import { Check, Circle, Clock3, FileText, RotateCcw } from 'lucide-react';
import { AngularMark, ReactMark } from '../ui/FrameworkMarks';
import { Button } from '../ui/Button';

function Decision() {
  const [decision, setDecision] = useState('');
  return (
    <>
      <div className="workflow-label">
        <FileText size={18} /> Expense report · 024
      </div>
      <h2>Reimburse $184.20?</h2>
      <p>Portland · One hotel night</p>
      <div className="workflow-row">
        <span>Receipt attached</span>
        <strong>Within policy</strong>
      </div>
      <div className="workflow-actions">
        {decision ? (
          <Button
            variant="secondary"
            onClick={() => setDecision('')}
            leadingIcon={<RotateCcw size={16} />}
          >
            Reset example
          </Button>
        ) : (
          <>
            <Button
              onClick={() =>
                setDecision(
                  'Approved. The agent can prepare the reimbursement.'
                )
              }
            >
              Approve
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                setDecision('Returned. The agent asks for a corrected report.')
              }
            >
              Request changes
            </Button>
          </>
        )}
      </div>
      <p role="status">{decision || 'Paused for your review.'}</p>
    </>
  );
}

const threads = [
  {
    name: 'Portland',
    step: '02',
    title: 'Choose a hotel',
    detail: 'Flights saved. Two hotels fit the travel policy.',
  },
  {
    name: 'Chicago',
    step: '03',
    title: 'Review the itinerary',
    detail: 'Flights and hotel saved. Waiting for approval.',
  },
];

function ThreadHistory() {
  const [selected, setSelected] = useState(0);
  const thread = threads[selected];
  return (
    <>
      <div className="workflow-label">
        <Clock3 size={18} /> Saved travel plans
      </div>
      <div className="workflow-actions">
        {threads.map(({ name }, i) => (
          <Button
            key={name}
            variant={selected === i ? 'primary' : 'secondary'}
            aria-pressed={selected === i}
            onClick={() => setSelected(i)}
          >
            {name}
          </Button>
        ))}
      </div>
      <div role="status">
        <h2>{thread.title}</h2>
        <p>{thread.detail}</p>
        <div className="workflow-row">
          <span>Checkpoint {thread.step}</span>
          <strong>{thread.name}</strong>
        </div>
      </div>
    </>
  );
}

const traffic = {
  Daily: [46, 60, 52, 78, 92, 40, 28],
  Monthly: [38, 71, 84, 55, 76, 83, 99],
};

function Dashboard() {
  const [period, setPeriod] = useState<keyof typeof traffic>('Daily');
  const values = traffic[period];
  return (
    <>
      <div className="workflow-label">
        <ReactMark /> Support dashboard
      </div>
      <div role="status">
        <h2>{values.reduce((a, b) => a + b)} tickets resolved</h2>
        <p>{period === 'Daily' ? 'Last 7 days' : 'Last 7 months'}</p>
        <div className="workflow-chart" aria-hidden="true">
          {values.map((value, i) => (
            <span
              key={i}
              style={{ '--bar-height': value + '%' } as CSSProperties}
            />
          ))}
        </div>
      </div>
      <div className="workflow-actions">
        {(['Daily', 'Monthly'] as const).map((unit) => (
          <Button
            key={unit}
            variant={unit === period ? 'primary' : 'secondary'}
            aria-pressed={unit === period}
            onClick={() => setPeriod(unit)}
          >
            {unit}
          </Button>
        ))}
      </div>
    </>
  );
}

function Plan() {
  const [done, setDone] = useState(1);
  const tasks = [
    'Read the itinerary',
    'Check flight availability',
    'Prepare a shortlist',
  ];
  return (
    <>
      <div className="workflow-label">
        <AngularMark /> Travel assistant
      </div>
      <h2>Plan a trip to Portland</h2>
      <div role="status">
        {tasks.map((task, index) => (
          <div className="workflow-row" key={task}>
            <span>{task}</span>
            {index < done ? (
              <Check role="img" aria-label="Complete" size={20} />
            ) : index === done ? (
              <strong>In progress</strong>
            ) : (
              <Circle role="img" aria-label="Waiting" size={15} />
            )}
          </div>
        ))}
      </div>
      <div className="workflow-actions">
        <Button onClick={() => setDone(done === tasks.length ? 1 : done + 1)}>
          {done === tasks.length ? 'Restart plan' : 'Complete step'}
        </Button>
      </div>
    </>
  );
}

const previews = {
  angular: Plan,
  react: Dashboard,
  approvals: Decision,
  threads: ThreadHistory,
};

export function WorkflowPreview({ kind }: { kind: keyof typeof previews }) {
  const Example = previews[kind];
  return (
    <aside className="workflow-frame" aria-label="Interactive example">
      <div className="workflow-demo">
        <Example />
      </div>
      <p className="workflow-note">
        Interactive illustration · Sample data only
      </p>
    </aside>
  );
}
