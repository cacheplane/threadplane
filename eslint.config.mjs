import nx from '@nx/eslint-plugin';

const boundaries = {
  enforceBuildableLibDependency: true,
  allow: [
    '^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$',
    '^.*/libs/cockpit-(docs|registry|shell|testing|ui)/src/index$',
    // The repo-root pricing config is shared with the website and
    // lives outside any Nx project on purpose.
    '^.*/pricing/tiers\\.config$',
  ],
  depConstraints: [
    {
      sourceTag: 'layer:core',
      onlyDependOnLibsWithTags: ['layer:core'],
      bannedExternalImports: ['@angular/*', 'react', 'react-dom', 'rxjs', '@langchain/*', '@ag-ui/*'],
    },
    {
      sourceTag: 'layer:content',
      onlyDependOnLibsWithTags: ['layer:core', 'layer:content', 'layer:a2ui'],
      bannedExternalImports: ['@angular/*', 'react', 'react-dom', 'rxjs', '@langchain/*', '@ag-ui/*'],
    },
    {
      sourceTag: 'layer:backend',
      onlyDependOnLibsWithTags: ['layer:core', 'layer:backend'],
      bannedExternalImports: ['@angular/*', 'react', 'react-dom'],
    },
    {
      sourceTag: 'layer:angular',
      // Its chat UI hands the development collector to the agent layer.
      onlyDependOnLibsWithTags: ['layer:core', 'layer:content', 'layer:render', 'layer:a2ui', 'layer:telemetry', 'layer:answer-ui', 'layer:angular'],
      bannedExternalImports: ['react', 'react/*', 'react-dom', 'react-dom/*', '@types/react', '@types/react-dom', '@langchain/*', '@ag-ui/*'],
    },
    {
      sourceTag: 'layer:react',
      onlyDependOnLibsWithTags: ['layer:core', 'layer:content', 'layer:a2ui', 'layer:answer-ui', 'layer:react'],
      bannedExternalImports: ['@angular/*', '@langchain/*', '@ag-ui/*'],
    },
    {
      // Both chats depend on it. Its specs drive an AG-UI session.
      sourceTag: 'layer:answer-ui',
      onlyDependOnLibsWithTags: ['layer:core', 'layer:content', 'layer:backend', 'layer:answer-ui'],
    },
    {
      sourceTag: '*',
      onlyDependOnLibsWithTags: ['*'],
    },
  ],
};

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/.next',
      '**/.next/**',
      '**/.vercel',
      '**/.vercel/**',
      '**/next-env.d.ts',
      // Locally assembled example bundles; source lives in examples/chat.
      'apps/website/public/demo/**',
      'apps/website/public/a2ui-gallery/**',
      'apps/website/public/chat-gallery/**',
      'apps/website/public/render-gallery/**',
      '**/.install-collector/**',
      'libs/a2ui/src/v1/engine.generated.js',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': ['error', boundaries],
    },
  },
  // Nx sees the lazy Answer UI chat runtime at project scope. The separate
  // Markdown adapter loads Pretable only when its table connects.
  {
    files: [
      'libs/angular/chat/src/lib/markdown/views/markdown-table.component.ts',
      'libs/angular/markdown/src/markdown.component.ts',
    ],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          ...boundaries,
          checkDynamicDependenciesExceptions: ['^@threadplane/answer-ui/tables$'],
        },
      ],
    },
  },
  // These shared files belong to their examples and have no package entry.
  ...[
    ['examples/ag-ui/angular/src/app/client-tools.ts', '^\\.\\./\\.\\./\\.\\./answer-ui-provenance$'],
    ['examples/ag-ui/angular/e2e/answer-ui.spec.ts', '^\\.\\./\\.\\./answer-ui\\.e2e$'],
    ['examples/react-e2e/conversation.spec.ts', '^\\.\\./ag-ui/answer-ui\\.e2e$'],
    ['cockpit/runtimes/aws-strands/angular/src/app/*.ts', '^\\.\\./\\.\\./\\.\\./shared/(approval-policy|receipt|recovery)$'],
    ['cockpit/runtimes/aws-strands/react/src/*.{ts,tsx}', '^\\.\\./\\.\\./shared/(approval-policy|receipt|recovery)$'],
  ].map(([file, source]) => ({
    files: [file],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        { ...boundaries, allow: [...boundaries.allow, source] },
      ],
    },
  })),
  // The standalone builds copy shared/projection.ts beside the two apps.
  // This private source file has no package entry point in the installed examples.
  ...['angular', 'react'].map((framework) => ({
    files: [`examples/chat/native/${framework}/src/*.{ts,tsx}`],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          ...boundaries,
          allow: [...boundaries.allow, '^\\.\\./\\.\\./shared/projection$'],
          // Nx records the delete test's Vitest mock as a lazy edge. The
          // application imports the chat entry point eagerly.
          checkDynamicDependenciesExceptions:
            framework === 'react' ? ['^@threadplane/react/chat$'] : [],
        },
      ],
    },
  })),
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
  // Growth libraries own shared server behavior, not application or publishing
  // orchestration. Keep deployment-specific imports at the app boundary.
  {
    files: ['libs/growth/src/**/*.ts', 'libs/growth-capture/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/apps/**', '**/marketing/**', '@threadplane-internal/marketing-*'],
          message: 'Shared Growth code must not depend on apps or publishing tools.',
        }],
      }],
    },
  },
  {
    files: ['apps/growth-research/src/**/*.ts', 'apps/growth-research/scripts/**/*.mts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/lifecycle/**', '**/website/**'],
          message: 'Research must consume shared libraries rather than another app implementation.',
        }],
      }],
    },
  },
  {
    files: ['marketing/**/*.ts', 'marketing/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/apps/**', '**/libs/growth/**', '@threadplane-internal/growth'],
          message: 'Publishing tools must not access contact or lifecycle internals.',
        }],
      }],
    },
  },
  // Inline-style guard — apps/website migrated off static inline styles
  // (docs/superpowers/specs/2026-08-29-inline-style-substrate-migration-design.md,
  // batches #848–#857). Flags identifier-keyed members of a style object
  // literal. The escape hatch for dynamic values — style={{ '--x': value }} —
  // uses string-literal keys and passes. Genuinely dynamic identifier-keyed
  // values (rare) get a targeted eslint-disable-next-line with a reason.
  // Escalated to 'error' after v0.0.61 per the plan's two-step; every former
  // warning site now uses the escape hatch or a data-* state, so the rule
  // guards at zero suppressions.
  {
    files: ['apps/website/src/**/*.tsx'],
    ignores: [
      // Satori-rendered OG images: inline styles are the only mechanism there.
      'apps/website/src/app/opengraph-image.tsx',
      // NOTE: [slug] would be a glob character class, so match by wildcard.
      'apps/website/src/app/blog/*/opengraph-image.tsx',
      // The shared card kit every card route renders through. Same reason:
      // Satori has no stylesheet, so every value is an inline style.
      'apps/website/src/app/card/**/*.tsx',
      // The GitHub Social Preview card, rendered by Satori through that same
      // kit. A Route Handler rather than a file-convention image, so it does
      // not match either opengraph-image pattern above.
      'apps/website/src/app/github-card/route.tsx',
      'apps/website/src/**/*.spec.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSXAttribute[name.name="style"] > JSXExpressionContainer > ObjectExpression > Property[key.type="Identifier"]',
          message:
            "Static presentation belongs in src/styles/*.css (see the substrate-migration spec). For dynamic values, set a CSS custom property: style={{ '--x': value }}.",
        },
      ],
    },
  },
];
