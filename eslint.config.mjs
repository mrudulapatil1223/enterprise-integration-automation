import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'reports/**', 'test-results/**', 'playwright-report/**'] },
  ...tseslint.configs.recommended,
);
