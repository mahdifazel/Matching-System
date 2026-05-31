// @ts-check
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importPlugin from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const backendFiles = ["apps/api/**/*.ts", "packages/contracts/**/*.ts", "packages/domain/**/*.ts"];

const frontendFiles = ["apps/web/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"];

const domainBoundaryFiles = ["packages/domain/**/*.ts", "apps/api/src/modules/*/domain/**/*.ts"];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "**/*.tsbuildinfo",
      ".tsbuildinfo",
      ".claude/**",
    ],
  },

  js.configs.recommended,

  ...tseslint.configs.recommendedTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },

  {
    files: ["**/*.{ts,tsx,mjs,cjs,js,jsx}"],
    plugins: { "import-x": importPlugin },
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          project: ["apps/*/tsconfig.json", "packages/*/tsconfig.json"],
          alwaysTryTypes: true,
        }),
      ],
    },
    rules: {
      "import-x/no-cycle": ["error", { maxDepth: Infinity }],
      "import-x/no-self-import": "error",
      "import-x/order": [
        "warn",
        {
          groups: [
            "builtin",
            "external",
            "internal",
            ["parent", "sibling"],
            "index",
            "object",
            "type",
          ],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
    },
  },

  {
    files: backendFiles,
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      "no-console": "error",
    },
  },

  {
    files: frontendFiles,
    plugins: {
      "jsx-a11y": jsxA11y,
      "react-hooks": reactHooks,
      react,
    },
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    settings: {
      react: { version: "detect" },
    },
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      "react/jsx-key": "error",
      "react/no-array-index-key": "warn",
    },
  },

  {
    files: domainBoundaryFiles,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["fastify", "fastify/*"],
              message: "Domain layer must not import fastify.",
            },
            {
              group: ["@prisma/client", "@prisma/client/*"],
              message: "Domain layer must not import @prisma/client.",
            },
            {
              group: ["**/infra/**", "**/infrastructure/**"],
              message: "Domain layer must not import from infra.",
            },
          ],
        },
      ],
    },
  },

  {
    files: ["**/*.config.{js,ts,mjs,cjs}", "vitest.shared.ts"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: null,
      },
    },
    ...tseslint.configs.disableTypeChecked,
  },

  prettier,
);
