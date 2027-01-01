import { defineRailway, project, service, volume } from 'railway/iac';

const projectId = '5d9f70b9-895c-4319-b1e2-9a433d68b57c';

export default defineRailway((ctx) => {
  if (ctx.projectId !== projectId || !ctx.isEnvironment('production')) {
    throw new Error('Expected the threadplane-ag-ui project in production.');
  }

  // Omitting these existing values plans a destructive reset to null.
  const data = volume('ag-ui-mastra-volume', {
    region: 'us-west2',
    sizeMB: 5000,
  });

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
  const serverless = {
    ...runtime,
    deploy: { ...runtime.deploy, sleepApplication: true },
  } as const;

  return project('threadplane-ag-ui', {
    id: projectId,
    variables: { managed: false },
    resources: [
      service('ag-ui-dev', runtime),
      service('ag-ui-maf', serverless),
      service('ag-ui-mastra', {
        ...serverless,
        volumeMounts: { '/data': data },
      }),
      data,
    ],
  });
});
