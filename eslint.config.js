import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'demo-dist/**', 'node_modules/**', 'legacy/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      ...hooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': true }],
      // Nada de estado global: a biblioteca vive inteira dentro de cada instância.
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'editorAPI', message: 'Sem variáveis globais.' },
        { object: 'window', property: 'documentBlocks', message: 'Sem variáveis globais.' },
        { object: 'window', property: 'imageLayout', message: 'Sem variáveis globais.' },
      ],
    },
  },
  {
    // Cores do tema vêm só de var(--tc-*). As cores de texto do conteúdo são dados
    // gravados e moram em src/palette.ts.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/palette.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Literal[value=/#[0-9a-fA-F]{6}\\b|\\b(?:rgba?|hsla?)\\(/], TemplateElement[value.raw=/#[0-9a-fA-F]{6}\\b|\\b(?:rgba?|hsla?)\\(/]',
          message: 'Cor solta: use var(--tc-*) ou uma constante de src/palette.ts.',
        },
      ],
    },
  },
);
