#!/bin/sh
set -eu
anchor build --ignore-keys
cmp target/idl/arunika.json packages/shared/idl/arunika.json
cmp target/types/arunika.ts packages/shared/idl/arunika.ts
cd apps/web
node scripts/escrow-test.cjs
