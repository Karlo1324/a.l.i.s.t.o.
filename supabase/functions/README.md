# Supabase Edge Functions

These functions run on Deno, not the web app's Node/browser TypeScript runtime.
Each function's `deno.json` maps package imports to Deno's `npm:` specifiers.
Keep that file alongside `index.ts` when deploying through the Supabase CLI.

## Editor and TypeScript checks

Run `npm ci` from the repository root to install the development dependencies.
The local `tsconfig.json` gives the regular TypeScript language server official
Deno types from `@types/deno`. Package imports resolve to the installed npm
dependencies for editor checks. Server-only types are not included in the
frontend's TypeScript project. No Deno editor extension is required.

From the repository root:

```sh
npm run typecheck:functions
```

## Deno runtime check

If the Deno CLI is installed, also check using its native module resolution:

```sh
deno task --config supabase/functions/deno.json check
```

The first Deno check needs network access to download dependencies. Neither
check runs the request handler, sends invitations, or requires Supabase secrets.
The TypeScript check uses the locally installed Supabase SDK version; Deno
resolves the version range in the function's import map independently.

The frontend's `tsc --noEmit` does not check these functions. Do not add them to
the frontend's `tsconfig.json` or suppress their diagnostics with `@ts-nocheck`.
