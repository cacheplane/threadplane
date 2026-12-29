import { useEffect, useState } from 'react';
import { basicCatalogId, createA2uiRuntime, type A2uiRuntime } from '@threadplane/a2ui/v1';
import { A2uiV1Surface } from '@threadplane/react/a2ui/v1';
import '@threadplane/react/a2ui/styles.css';

const visit = {
  version: '1.0',
  createSurface: {
    surfaceId: 'visit',
    catalogId: basicCatalogId,
    dataModel: { time: ['10:00 AM'] },
    components: [{
      id: 'root', component: 'ChoicePicker', displayStyle: 'chips',
      label: 'When should we visit Powell’s Books?',
      options: ['9:30 AM', '10:00 AM', '10:30 AM'].map(value => ({ label: value, value })),
      value: { '@path': '/time' },
    }],
  },
};

export default function App() {
  const [runtime, setRuntime] = useState<A2uiRuntime>();

  useEffect(() => {
    const session = createA2uiRuntime();
    session.apply(visit);
    setRuntime(session);
    return () => session.dispose();
  }, []);

  return runtime && <A2uiV1Surface runtime={runtime} surfaceId="visit" />;
}
