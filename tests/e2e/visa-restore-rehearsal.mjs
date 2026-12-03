import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import postgres from "postgres";
import { closeDatabase, openDatabase } from "../../apps/api/dist/db/database.js";

const execute = promisify(execFile);

export async function rehearseVisaRestore({ source, originalDocuments, verify }) {
  const uri = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost"].includes(uri.hostname), "The restore rehearsal requires local PostgreSQL.");
  const [{ schema }] = await source`SELECT current_schema() AS schema`;
  assert.match(schema, /^tig_e2e_[0-9a-f]{16}$/);
  const sourceDb = decodeURIComponent(uri.pathname.slice(1));
  assert.match(sourceDb, /^[A-Za-z0-9_-]+$/, "Set a plain local database name in TEST_DATABASE_URL.");
  const restoreDb = `tig_visa_restore_${randomBytes(8).toString("hex")}`;
  assert.match(restoreDb, /^tig_visa_restore_[0-9a-f]{16}$/);
  assert.notEqual(restoreDb, sourceDb);

  const tmpRoot = resolve(tmpdir());
  const scratch = await mkdtemp(join(tmpRoot, "tig-visa-restore-"));
  const archive = join(scratch, "database.dump");
  const snapshot = join(scratch, "document-snapshot");
  const restoredDocuments = join(scratch, "restored-documents");
  const control = postgres(uri.href, { max: 1, connect_timeout: 5, onnotice: () => {} });
  const pgEnv = {
    ...process.env,
    PGHOST: uri.hostname,
    PGPORT: uri.port || "5432",
    PGUSER: decodeURIComponent(uri.username),
    PGPASSWORD: decodeURIComponent(uri.password),
    PGSSLMODE: uri.searchParams.get("sslmode") ?? "prefer",
  };
  delete pgEnv.PGHOSTADDR;
  delete pgEnv.PGSERVICE;
  let created = false;
  let switched = false;

  function pg(command, args) {
    const name = process.platform === "win32" ? `${command}.exe` : command;
    const executable = process.env.TIG_PG_BIN ? join(process.env.TIG_PG_BIN, name) : name;
    return execute(executable, args, { env: pgEnv, timeout: 60_000, windowsHide: true });
  }

  try {
    // The fixture has finished writes. Keep the database and object snapshot together.
    await pg("pg_dump", ["--no-password", "--format=custom", "--no-owner", "--no-privileges",
      "--schema", schema, "--file", archive, "--dbname", sourceDb]);
    await cp(originalDocuments, snapshot, { recursive: true, force: false, errorOnExist: true });
    await control`CREATE DATABASE ${control(restoreDb)} TEMPLATE template0`;
    created = true;
    await pg("pg_restore", ["--no-password", "--no-owner", "--no-privileges", "--exit-on-error",
      "--dbname", restoreDb, archive]);
    await cp(snapshot, restoredDocuments, { recursive: true, force: false, errorOnExist: true });

    const restoredUri = new URL(uri);
    restoredUri.pathname = `/${restoreDb}`;
    const originalMigrations = await source`SELECT version FROM schema_migrations ORDER BY version`;
    await closeDatabase();
    switched = true;
    const restored = openDatabase(restoredUri.href, schema);
    assert.deepEqual(await restored`SELECT version FROM schema_migrations ORDER BY version`, originalMigrations);
    await verify(restoredDocuments);
    return originalMigrations.at(-1).version;
  } finally {
    try {
      if (switched) {
        await closeDatabase();
        openDatabase(uri.href, schema);
      }
      if (created) await control`DROP DATABASE ${control(restoreDb)}`;
    } finally {
      await control.end({ timeout: 5 });
      const target = resolve(scratch);
      assert.ok(dirname(target) === tmpRoot && basename(target).startsWith("tig-visa-restore-"));
      await rm(target, { recursive: true, force: true });
    }
  }
}
