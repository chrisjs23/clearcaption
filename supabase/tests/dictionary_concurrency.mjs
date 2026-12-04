// Run from the repo root as a regular user with initdb and pg_ctl on PATH.
// Install the test-only pg driver in a temporary prefix, then run:
// NODE_PATH=/path/to/test-prefix/node_modules node supabase/tests/dictionary_concurrency.mjs
// This starts a fresh cluster on a private Unix socket. It never uses the linked project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const { Pool } = createRequire(import.meta.url)("pg");
const directory = mkdtempSync(join(tmpdir(), "cc-quota-"));
const data = join(directory, "data");
let started = false;
let pool;

// Each worker gets its own transaction and identity. Release them together only
// after PostgreSQL reports that all of them are waiting on the daily-counter table.
async function race(owner, users) {
  const clients = await Promise.all(users.map(() => pool.connect()));
  const sql = "select public.reserve_dictionary_lookup() as status";
  try {
    await Promise.all(clients.map(async (client, i) => {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims',$1,true)",
        [JSON.stringify({ sub: users[i], role: "authenticated" })]);
    }));
    await owner.query("begin");
    await owner.query("lock clearcaption_private.dictionary_daily_totals in exclusive mode");
    // Collect failures immediately so cleanup can release all waiting sessions.
    const finished = Promise.allSettled(clients.map(async client => {
      const result = await client.query(sql);
      await client.query("commit");
      return result.rows[0].status;
    }));
    let blocked = 0;
    try {
      for (let i = 0; blocked < clients.length && i < 500; i++) {
        await owner.query("select pg_stat_clear_snapshot()");
        const { rows } = await owner.query(
          "select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and query = $1", [sql]);
        blocked = rows[0].n;
        if (blocked < clients.length) await setTimeout(10);
      }
    } finally {
      await owner.query("commit");
    }
    const results = await finished;
    assert.equal(blocked, clients.length, "All worker connections must contend");
    return results.map(result => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
  } finally {
    for (const client of clients) client.release(true);
  }
}

try {
  execFileSync("initdb", ["--auth=trust", "--no-locale", "--encoding=UTF8", "--username=postgres", "-D", data]);
  execFileSync("pg_ctl", ["-D", data, "-l", join(directory, "postgres.log"),
    "-o", `-c listen_addresses='' -k '${directory}'`, "-w", "start"]);
  started = true;
  pool = new Pool({ database: "postgres", user: "postgres", host: directory, port: 5432, max: 23 });
  const owner = await pool.connect();
  try {
    await owner.query(`
      create role authenticated; create role anon; create schema auth;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$
        select (current_setting('request.jwt.claims',true)::jsonb ->> 'sub')::uuid
      $$;
      grant usage on schema auth to anon,authenticated;
    `);
    for (const file of readdirSync("supabase/migrations").filter(f => f.endsWith(".sql")).sort()) {
      await owner.query(readFileSync(join("supabase/migrations", file), "utf8"));
    }
    await owner.query(readFileSync("supabase/tests/dictionary_quota.sql", "utf8"));
    assert.equal((await owner.query("select count(*)::int as n from clearcaption_private.dictionary_daily_totals")).rows[0].n, 0);

    const users = Array.from({ length: 21 }, () => randomUUID());
    await owner.query("insert into auth.users(id) select unnest($1::uuid[])", [users]);
    const single = await race(owner, Array(20).fill(users[0]));
    assert.equal(single.filter(v => v === "allowed").length, 10);
    assert.equal(single.filter(v => v === "user_limit").length, 10);
    const total = () => owner.query("select attempts from clearcaption_private.dictionary_daily_totals");
    assert.equal((await total()).rows[0].attempts, 10);
    console.log("PASS 20 concurrent requests for one user took exactly 10 slots");

    await owner.query("update clearcaption_private.dictionary_daily_totals set attempts = 95");
    const multiple = await race(owner, users.slice(1));
    assert.equal(multiple.filter(v => v === "allowed").length, 5);
    assert.equal(multiple.filter(v => v === "global_limit").length, 15);
    assert.equal((await total()).rows[0].attempts, 100);
    const charged = await owner.query("select count(*)::int as n from clearcaption_private.dictionary_user_totals where attempts = 1");
    assert.equal(charged.rows[0].n, 5);
    console.log("PASS 20 concurrent users took exactly 5 remaining global slots");

    await owner.query("delete from auth.users where id = any($1)", [users]);
    assert.equal((await total()).rows[0].attempts, 100);
  } finally {
    owner.release(true);
  }
} finally {
  if (pool) await pool.end();
  if (started) execFileSync("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(directory, { recursive: true, force: true });
}
