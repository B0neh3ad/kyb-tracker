import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import crypto from "node:crypto";
const token = () => crypto.randomBytes(32).toString("hex");
fs.mkdirSync(".local", { recursive: true, mode: 0o700 });
const file = ".local/env";
if (!fs.existsSync(file))
  fs.writeFileSync(
    file,
    `LOCAL_TEST=1
POSTGRES_URL=postgres://postgres:${token()}@127.0.0.1:55438/postgres
APP_SECRET=${token()}
DONATIONS=1
`,
    { mode: 0o600 },
  );
process.loadEnvFile(file);
const pg = new EmbeddedPostgres({
  databaseDir: ".local/db",
  password: new URL(process.env.POSTGRES_URL).password,
  port: 55438,
  user: "postgres",
  persistent: true,
  autoRehydrateSymlinks: true,
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1", "-c", "log_min_error_statement=panic"],
});
if (!fs.existsSync(".local/db/PG_VERSION")) await pg.initialise();
await pg.start();
const c = pg.getPgClient("postgres");
await c.connect();
if (
  !(await c.query("select 1 from pg_namespace where nspname='kyb'")).rowCount
) {
  await c.query(
    "begin;create role anon;create role authenticated;" +
      fs.readFileSync(
        "supabase/migrations/20261221055839_tracker.sql",
        "utf8",
      ) +
      ";commit",
  );
}
if (
  !(
    await c.query(
      "select 1 from information_schema.columns where table_schema='kyb' and table_name='users' and column_name='email_ciphertext'",
    )
  ).rowCount
) {
  await c.query(
    fs.readFileSync(
      "supabase/migrations/20261221064137_email_reset.sql",
      "utf8",
    ),
  );
}
if (
  !(
    await c.query(
      "select 1 from pg_constraint where conrelid='kyb.points'::regclass and conname='points_publication_time'",
    )
  ).rowCount
) {
  await c.query(
    fs.readFileSync(
      "supabase/migrations/20261221082316_immediate_location.sql",
      "utf8",
    ),
  );
}
if (
  !(
    await c.query(
      "select 1 from pg_constraint where conrelid='kyb.requests'::regclass and conname='requests_actor'",
    )
  ).rowCount
) {
  await c.query(
    fs.readFileSync(
      "supabase/migrations/20261221101554_guest_donations.sql",
      "utf8",
    ),
  );
}
if (
  !(
    await c.query(
      "select 1 from information_schema.columns where table_schema='kyb' and table_name='requests' and column_name='map_message'",
    )
  ).rowCount
) {
  await c.query(
    fs.readFileSync(
      "supabase/migrations/20261222050111_donation_bubbles.sql",
      "utf8",
    ),
  );
}
if (
  !(await c.query("select to_regclass('kyb.point_notes') as notes")).rows[0]
    .notes
) {
  await c.query(
    fs.readFileSync(
      "supabase/migrations/20261222054533_point_notes.sql",
      "utf8",
    ),
  );
}
await c.end();
console.log("Local PostgreSQL ready");
for (const s of ["SIGINT", "SIGTERM"])
  process.once(s, async () => {
    await pg.stop();
    process.exit();
  });
