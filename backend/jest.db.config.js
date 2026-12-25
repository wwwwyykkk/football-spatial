/**
 * 真实 PostGIS 集成测试配置
 * 使用独立测试库（默认 football_gis_test），globalSetup 会重建库并执行 migrations 001~N + 种子数据。
 * 运行：npm run test:db
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__/integration/db'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  testMatch: ['**/*.db.test.ts'],
  setupFiles: ['<rootDir>/__tests__/integration/db/setupEnv.js'],
  globalSetup: '<rootDir>/__tests__/integration/db/globalSetup.js',
  globalTeardown: '<rootDir>/__tests__/integration/db/globalTeardown.js',
  testTimeout: 60000,
  maxWorkers: 1,
};
