import { defineRailway, project, service } from 'railway/iac';

const projectId = '99c253cd-1ecf-4ebe-b048-70169ed10f55';

export default defineRailway((ctx) => {
  if (ctx.projectId !== projectId || !ctx.isEnvironment('production')) {
    throw new Error('Expected the ag-ui-demo project in production.');
  }

  // Each railway up runs from the service's Docker build context.
  const runtime = {
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile' },
    deploy: {
      healthcheckPath: '/ok',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
    },
    replicas: { 'us-west2': 1 },
  } as const;

  return project('ag-ui-demo', {
    id: projectId,
    variables: { managed: false },
    resources: [service('ag-ui-demo', runtime)],
  });
});
