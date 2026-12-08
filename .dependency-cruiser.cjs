/** Правила зависимостей слоёв (см. раздел «Правила зависимостей» в AGENTS.md). */
const EXTERNAL_ALLOWED_IN_SHARED = 'node_modules/(zod|fflate|fast-xml-parser)/';

/** @type {import('dependency-cruiser').IConfiguration} */
// eslint-disable-next-line no-undef
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'shared-external-deps',
      comment: 'shared/ импортирует только zod, fflate, fast-xml-parser',
      severity: 'error',
      from: { path: '^src/shared/', pathNot: '[.]test[.]ts$' },
      to: {
        dependencyTypesNot: ['local', 'type-only'],
        pathNot: ['^src/shared/', EXTERNAL_ALLOWED_IN_SHARED],
      },
    },
    {
      name: 'shared-no-outside',
      comment: 'shared/ не импортирует server/ и client/',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/(server|client)/' },
    },
    {
      name: 'shared-pack-is-leaf',
      severity: 'error',
      from: { path: '^src/shared/pack/' },
      to: { path: '^src/shared/', pathNot: '^src/shared/pack/' },
    },
    {
      name: 'shared-game-only-pack',
      severity: 'error',
      from: { path: '^src/shared/game/' },
      to: { path: '^src/shared/(siq|protocol)/' },
    },
    {
      name: 'shared-siq-only-pack',
      severity: 'error',
      from: { path: '^src/shared/siq/' },
      to: { path: '^src/shared/(game|protocol)/' },
    },
    {
      name: 'shared-protocol-only-game-pack',
      severity: 'error',
      comment: 'protocol знает про siq только схему отчёта об импорте (siq/report.ts)',
      from: { path: '^src/shared/protocol/' },
      to: { path: '^src/shared/siq/', pathNot: '^src/shared/siq/report[.]ts$' },
    },
    {
      name: 'client-server-isolation',
      comment: 'client/ и server/ никогда не импортируют друг друга',
      severity: 'error',
      from: { path: '^src/client/' },
      to: { path: '^src/server/' },
    },
    {
      name: 'server-client-isolation',
      severity: 'error',
      from: { path: '^src/server/' },
      to: { path: '^src/client/' },
    },
    {
      name: 'transport-no-storage',
      comment: 'transport работает только через services',
      severity: 'error',
      from: { path: '^src/server/transport/' },
      to: { path: '^src/server/storage/' },
    },
    {
      name: 'services-no-transport',
      severity: 'error',
      from: { path: '^src/server/services/' },
      to: { path: '^src/server/transport/' },
    },
    {
      name: 'storage-only-shared',
      severity: 'error',
      from: { path: '^src/server/storage/' },
      to: { path: '^src/server/(transport|services)/' },
    },
    {
      name: 'services-no-http-socket',
      comment: 'services не знают про Socket.IO и Fastify',
      severity: 'error',
      from: { path: '^src/server/services/' },
      to: { path: 'node_modules/(socket[.]io|fastify|@fastify)/', },
    },
    {
      name: 'main-entry-only',
      comment: 'никто не импортирует server/main.ts',
      severity: 'error',
      from: { pathNot: '^src/server/main[.]ts$' },
      to: { path: '^src/server/main[.]ts$' },
    },
    {
      name: 'client-screens-top',
      comment: 'screens не импортируют друг друга по циклу и никем не импортируются, кроме app',
      severity: 'error',
      from: { path: '^src/client/', pathNot: '^src/client/(app|screens)/' },
      to: { path: '^src/client/screens/' },
    },
    {
      name: 'client-app-top',
      severity: 'error',
      from: { path: '^src/client/', pathNot: '^src/client/(app|main)' },
      to: { path: '^src/client/app/' },
    },
    {
      name: 'client-features-isolated',
      comment: 'features не импортируют друг друга',
      severity: 'error',
      from: { path: '^src/client/features/([^/]+)/' },
      to: { path: '^src/client/features/([^/]+)/', pathNot: '^src/client/features/$1/' },
    },
    {
      name: 'client-ui-lib-low',
      comment: 'ui/ и lib/ не импортируют features, screens',
      severity: 'error',
      from: { path: '^src/client/(ui|lib)/' },
      to: { path: '^src/client/(features|screens)/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Генерированный Paraglide-код (src/client/i18n/paraglide) не анализируем.
    exclude: { path: '^src/client/i18n/paraglide/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.client.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
