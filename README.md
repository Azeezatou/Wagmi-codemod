# Wagmi Codemod

A conservative Codemod CLI package for migrating common wagmi v1 patterns to wagmi v2.

The codemod uses Codemod's JSSG runtime and intentionally avoids unsafe rewrites. When a migration is ambiguous, it leaves a `TODO: wagmi-v2-migration` comment and points to the manual guidance in `ai-instructions.md`.

## What It Migrates

- Import path updates, including `wagmi/chains` to `viem/chains`
- `WagmiConfig` imports and JSX usage to `WagmiProvider`
- Connector class constructors to v2 connector functions where safe
- Common hook renames such as `useContractRead` to `useReadContract`
- Basic `configureChains` and `createClient` setup to `createConfig` with `http()` transports
- TanStack Query options moved under hook-level `query` objects

## Project Structure

```text
wagmi-v1-to-v2/
  jssg/
    transform-imports.ts
    transform-config.ts
    transform-hooks.ts
    transform-connectors.ts
    transform-query-params.ts
  tests/
    imports/
    config/
    hooks/
    connectors/
    query-params/
  ai-instructions.md
  workflow.yaml
  .codemodrc.json
```

## Validate The Workflow

```bash
npx codemod workflow validate -w workflow.yaml
```

## Run Tests

Run each transform with its matching fixture filter:

```bash
npx codemod jssg test -l tsx jssg/transform-imports.ts tests --filter imports -v
npx codemod jssg test -l tsx jssg/transform-connectors.ts tests --filter connectors -v
npx codemod jssg test -l tsx jssg/transform-config.ts tests --filter config -v
npx codemod jssg test -l tsx jssg/transform-hooks.ts tests --filter hooks -v
npx codemod jssg test -l tsx jssg/transform-query-params.ts tests --filter query-params -v
```

## Smoke Test Against A Local App

Replace the source path with the real path to a wagmi v1 app:

```bash
cp -R /Users/mac/Desktop/projects/my-wagmi-v1-app /tmp/wagmi-v2-smoke
npx codemod workflow run -w workflow.yaml -t /tmp/wagmi-v2-smoke
```

If you do not have a full app available, test against one fixture:

```bash
mkdir -p /tmp/wagmi-v2-smoke
cp tests/config/input.tsx /tmp/wagmi-v2-smoke/App.tsx
npx codemod workflow run -w workflow.yaml -t /tmp/wagmi-v2-smoke
sed -n '1,220p' /tmp/wagmi-v2-smoke/App.tsx
```

## Manual Follow-Up

Read `ai-instructions.md` after running the codemod. It explains how to handle intentionally skipped migrations, including:

- `usePrepareContractWrite` plus `useContractWrite`
- mutation hook argument restructuring
- `useNetwork` when both `chain` and `chains` are destructured
- custom provider setup from `configureChains`
- custom connector options

## Push To GitHub

Create a GitHub repository first, then run:

```bash
git init
git add .
git commit -m "Initial wagmi v1 to v2 codemod"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/wagmi-v1-to-v2.git
git push -u origin main
```

If the repository already exists locally, skip `git init` and only add the remote if one is not already configured.
