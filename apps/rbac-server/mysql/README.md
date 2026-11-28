# Local MySQL storage

## Large material files

New uploads are streamed one file per request (up to 50 MiB each) to
`apps/rbac-server/data/material-files/`. MySQL retains attachment metadata,
file identifiers and employee/contract associations. Include this directory
alongside MySQL in backups. Existing inline attachments remain readable.
There is no application limit on aggregate attachment size or count. Files are
uploaded before saving the form and retained for retries if the form save fails.
Only the uploading user can attach a newly uploaded file; existing employee
attachments continue to use the employee access checks for downloading/editing.

## Data dictionaries

Selectable option values are stored in `data_dictionary_items`. Contract types
use `dict_type = 'contract_type'`; the API reads enabled rows for the current
tenant and contract saves reject values that are not present in that table.
The five historical contract types are seeded once per tenant on startup.

Add an option:

```sql
INSERT INTO data_dictionary_items
  (id, tenant_id, dict_type, item_value, item_label, sort_order, enabled, created_at, updated_at)
VALUES
  (UUID(), 'demo-company', 'contract_type', '外包合同', '外包合同', 60, 1, NOW(3), NOW(3));
```

Disable an option without breaking existing records:

```sql
UPDATE data_dictionary_items SET enabled = 0, updated_at = NOW(3)
WHERE tenant_id = 'demo-company' AND dict_type = 'contract_type' AND item_value = '其他合同';
```

Change labels through `item_label`. Avoid changing `item_value` after contracts
reference it; disable the old value and add a new one instead.

The local backend reads `apps/rbac-server/.env.local` (ignored by Git).
Set `RBAC_STORAGE=mysql` and `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`,
`MYSQL_USER`, `MYSQL_PASSWORD`. Environment variables override the local file.
Restart the backend after configuration changes. `/health` reports the active
storage engine. A failed MySQL connection never falls back to SQLite.

The backend now defaults to `127.0.0.1:7133`; the development frontend on
`http://127.0.0.1:5777` proxies `/api` to that port. `RBAC_PORT` can override
the backend port, but the frontend proxy must match. The former service on
7132 is not used by this frontend configuration.

`schema.sql` mirrors the project's existing document tables. Import existing
data before starting MySQL storage. Startup does not seed users or reset passwords.
Migration markers must accompany imported data to avoid rerunning demo migrations.

The dependency-free client is limited to loopback MySQL, protocol 4.1 text queries,
`caching_sha2_password` and `mysql_native_password`. It uses a worker connection
to preserve the existing synchronous store API and transaction boundaries.
SQL parameter values are encoded as UTF-8 hex literals, including JSON attachments.
This is a local-development adapter, not a general-purpose remote MySQL driver:
remote hosts, TLS, pooling, automatic reconnect and arbitrary prepared SQL are not
supported. Restart the backend if its connection is lost. Do not put question-mark
literals or comments in parameterized queries; placeholders are positional `?`.

Tests that pass an explicit SQLite path (including `:memory:`) continue to use
isolated SQLite data. `RBAC_STORAGE=sqlite` selects the original SQLite database.
Switching back does not copy subsequent MySQL changes into SQLite.

Run the live integration check with `RBAC_TEST_MYSQL=1` and
`node --test apps/rbac-server/test/mysql.test.mjs` from the project root.
It verifies transactions, UTF-8 JSON, persistence, login/refresh/logout and the
employee API. Temporary resource data is removed; a normal login audit remains.
