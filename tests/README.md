# Tests

- `integration/`: real services against the real local database (Docker must be running). One file per feature, plus the access matrix, tenant isolation and Row-Level Security suites. `helpers.ts` has shared fixtures and clean-up.
- `setup.ts`, `stubs/`: test environment set-up.
- Unit tests live next to the code they test (`src/**/*.test.ts`).

Run all with `npm test`. More: [code structure](../docs/03-architecture/code-structure.md#tests).
