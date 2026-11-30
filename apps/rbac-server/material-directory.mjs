import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseConfig } from './database-config.mjs';

// Node tests must never prune or delete a running site's attachment directory.
export const MATERIAL_DIRECTORY = process.env.NODE_TEST_CONTEXT
  ? mkdtempSync(join(tmpdir(), 'rbac-material-test-'))
  : databaseConfig().materialDirectory || fileURLToPath(new URL('./data/material-files/', import.meta.url));
mkdirSync(resolve(MATERIAL_DIRECTORY), { recursive: true });
