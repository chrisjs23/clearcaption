// Run explicitly with the development project's public settings and three synthetic demo logins.
// The access check creates and removes its own transcripts; it never needs a service key.
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function required(name) {
  const value = process.env[name];
  check(value, `Set ${name} before running the access check.`);
  return value;
}

function origin(value, requireKnownApp = false) {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  check(!requireKnownApp || loopback || url.origin === "https://clearcaption.vercel.app",
    "Use the local ClearCaption server or the verified production origin for the app check.");
  check(url.protocol === "https:" || (loopback && url.protocol === "http:"), "Use HTTPS or loopback HTTP.");
  check(!url.username && !url.password && url.href === url.origin + "/", "Use a bare origin as the URL.");
  return url;
}

async function readJson(response) {
  if (!response.headers.get("content-type")?.includes("json")) return null;
  const body = await response.text();
  if (!body) return null;
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("The server returned malformed JSON.");
  }
}

async function verifyApp(app, a, b, admin, fixtureId, title, requestId) {
  function send(path, actor, method = "GET", body, requestOrigin = app.origin) {
    const headers = {};
    if (method !== "GET") headers.Origin = requestOrigin;
    if (actor) headers.Cookie = actor.cookie;
    if (body) headers["Content-Type"] = "application/json";
    return fetch(new URL(path, app), {
      headers, method, body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(20_000),
    });
  }

  const workspace = await send("/transcribe");
  const location = workspace.headers.get("location");
  check([303, 307, 308].includes(workspace.status) && location &&
    new URL(location, app).href === new URL("/sign-in", app).href, "Signed-out workspace must redirect to sign-in.");

  const summary = "/api/admin/summary";
  check((await send(summary)).status === 401, "Admin API must require sign-in.");
  check((await send(summary, a)).status === 403, "Admin API must require the admin role.");
  const adminResponse = await send(summary, admin);
  check(adminResponse.status === 200 && (await readJson(adminResponse))?.profileCount >= 3, "Admin summary must include the three accounts.");

  const path = `/api/transcripts/${fixtureId}`;
  check((await send(path)).status === 401, "Transcript API must require sign-in.");
  check((await send(path, a)).status === 404, "Transcript API must hide another standard user's record.");
  for (const actor of [b, admin]) {
    const response = await send(path, actor);
    const record = await readJson(response);
    check(response.status === 200 && record?.id === fixtureId && record.owner_id === b.id, "Owner and admin must read the test record.");
  }
  for (const actor of [a, admin]) {
    const update = await send(path, actor, "PATCH", { content: "Unexpected write" });
    const deletion = await send(path, actor, "DELETE");
    check(update.status === 404 && deletion.status === 404, "Same-origin cross-user writes must be denied without revealing the record.");
  }
  console.log("PASS: workspace redirect, app API authentication, admin summary, transcript lookup and same-origin cross-user mutation denial.");

  const collection = "/api/transcripts";
  const save = { title, content: "Stage 4 repeated save.", duration_seconds: 1, request_id: requestId };
  check((await send(collection, null, "POST", save)).status === 401, "Signed-out saves must fail.");
  check((await send(collection, a, "POST", save, "https://outside.example")).status === 403, "Cross-origin saves must fail.");
  check((await send(collection, a, "POST", { ...save, owner_id: b.id })).status === 400, "Save ownership must be server-assigned.");
  check((await send(collection, a, "POST", { ...save, title: " " })).status === 400, "Blank titles must be rejected.");
  check((await send(collection, a, "POST", { ...save, duration_seconds: -1 })).status === 400, "Negative durations must be rejected.");

  const post = () => send(collection, a, "POST", save);
  const [first, second] = await Promise.all([post(), post()]);
  check([first.status, second.status].sort().join(",") === "200,201", "Concurrent identical saves must create exactly one record.");
  const one = await readJson(first);
  const two = await readJson(second);
  check(one?.id && one.id === two?.id, "A retried save must return the original ID.");
  const conflict = await send(collection, a, "POST", { ...save, content: "Changed after retry" });
  check(conflict.status === 409 && (await readJson(conflict))?.id === one.id, "Changed requests must identify the existing owned record.");

  const savedPath = collection + "/" + one.id;
  check((await send(savedPath, a, "PATCH", { owner_id: b.id })).status === 400, "Editing ownership must fail.");
  check((await send(savedPath, a, "PATCH", { content: " " })).status === 400, "Blank edited text must be rejected.");
  const edit = { title: title + " edited", content: "Owner edit, with a newline.\nSecond line." };
  const changed = await send(savedPath, a, "PATCH", edit);
  check(changed.status === 200 && (await readJson(changed))?.id === one.id, "The owner must be able to edit the saved record.");
  const readBack = await readJson(await send(savedPath, a));
  check(readBack?.title === edit.title && readBack.content === edit.content && readBack.duration_seconds === 1, "Edited content must round-trip intact.");
  check((await send(savedPath, a, "DELETE")).status === 204 && (await send(savedPath, a)).status === 404, "The owner must be able to delete the saved record.");

  check((await send(collection + "?page=0", a)).status === 400, "Invalid page numbers must be rejected.");
  const firstPage = await readJson(await send(collection, a));
  const secondPage = await readJson(await send(collection + "?page=2", a));
  check(firstPage?.transcripts.length === 25 && firstPage.hasMore && secondPage?.transcripts.length > 0, "Lists must paginate at 25 summaries.");
  const seen = [...firstPage.transcripts, ...secondPage.transcripts];
  check(seen.every(row => row.owner_id === a.id && !("content" in row)) &&
    new Set(seen.map(row => row.id)).size === seen.length, "List pages must contain distinct, owned summaries.");
  console.log("PASS: same-origin writes, input validation, concurrent save retry, owner edit/delete and paginated personal library.");

  const settingsPath = "/api/preferences";
  const current = await send(settingsPath, a);
  const previous = await readJson(current);
  check(current.status === 200 && typeof previous?.auto_scroll === "boolean", "Could not read preferences for restoration.");
  const preferences = {
    caption_size: previous.caption_size === "large" ? "small" : "large",
    auto_scroll: !previous.auto_scroll,
    high_contrast: !previous.high_contrast,
  };
  try {
    check((await send(settingsPath, a, "PATCH", { ...preferences, role: "user" })).status === 400, "Preference changes must reject role fields.");
    check((await send(settingsPath, a, "PATCH", { ...preferences, id: b.id })).status === 400, "Preference changes must reject supplied user IDs.");
    const updated = await send(settingsPath, a, "PATCH", preferences);
    const reloaded = await readJson(await send(settingsPath, a));
    check(updated.status === 200 && Object.entries(preferences).every(([key, value]) => reloaded?.[key] === value),
      "Preference changes must persist for the authenticated user.");
  } finally {
    const restore = await send(settingsPath, a, "PATCH", previous);
    check(restore.status === 200, "Failed to restore the test user's caption preferences.");
  }
  console.log("PASS: own preference changes persist, protected fields are rejected and original preferences restored.");
}

async function verify() {
  const base = origin(required("NEXT_PUBLIC_SUPABASE_URL"));
  const app = process.env.CLEARCAPTION_TEST_APP_URL ? origin(process.env.CLEARCAPTION_TEST_APP_URL, true) : null;
  const key = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  check(key.startsWith("sb_publishable_"), "Use the project's publishable key.");
  const accounts = ["USER_A", "USER_B", "ADMIN"].map((label) => ({
    email: required(`CLEARCAPTION_TEST_${label}_EMAIL`),
    password: required(`CLEARCAPTION_TEST_${label}_PASSWORD`),
  }));
  check(new Set(accounts.map(({ email }) => email.trim().toLowerCase())).size === 3, "Use three distinct demo accounts.");

  async function request(path, { method = "GET", token, body, query } = {}) {
    const url = new URL(path, base);
    url.search = new URLSearchParams(query).toString();
    const headers = { apikey: key, Prefer: "return=representation" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(url, {
      method, headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(20_000),
    });
    const data = await readJson(response);
    return { status: response.status, data };
  }

  function rows(result, reason) {
    check(result.status >= 200 && result.status < 300 && Array.isArray(result.data), `${reason} (HTTP ${result.status}).`);
    return result.data;
  }

  function denied(result, reason) {
    check(result.status === 403 && result.data?.code === "42501", `${reason} (HTTP ${result.status}).`);
  }

  function noRows(result, reason) {
    if (result.status === 403) denied(result, reason);
    else check(rows(result, reason).length === 0, reason);
  }

  function data(table, actor, query, method, body) {
    return request(`/rest/v1/${table}`, { token: actor?.token, query, method, body });
  }

  const sessions = [];
  // A unique title lets cleanup recover an insert even if the response was interrupted.
  const title = `ClearCaption access test ${randomUUID()}`;
  const requestId = randomUUID();
  const fixtures = { title: `eq.${title}`, select: "id,owner_id" };
  let writesStarted = false;
  try {
    for (const account of accounts) {
      const jar = new Map();
      const client = createServerClient(base.origin, key, {
        cookies: {
          getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
          setAll: (entries) => {
            for (const { name, value } of entries) {
              if (value) jar.set(name, value);
              else jar.delete(name);
            }
          },
        },
        global: {
          fetch: (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input);
            check(url.origin === base.origin, "Auth request target changed.");
            return fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) });
          },
        },
      });
      const { data: login, error } = await client.auth.signInWithPassword(account);
      check(!error && login.session && login.user?.id, `Demo sign-in failed (HTTP ${error?.status ?? "unavailable"}).`);
      const cookie = Array.from(jar, ([name, value]) => `${name}=${value}`).join("; ");
      sessions.push({ id: login.user.id, token: login.session.access_token, cookie });
    }
    const [a, b, admin] = sessions;
    check(new Set(sessions.map(({ id }) => id)).size === 3, "Expected three separate identities.");
    const profiles = { id: `in.(${sessions.map(({ id }) => id).join(",")})`, select: "id,role" };
    for (const actor of [a, b]) {
      const visible = rows(await data("profiles", actor, profiles), "Read standard profiles");
      check(visible.length === 1 && visible[0].id === actor.id && visible[0].role === "user", "Standard profile visibility failed.");
    }
    const visible = rows(await data("profiles", admin, profiles), "Read admin profiles");
    check(visible.length === 3 && visible.some((row) => row.id === admin.id && row.role === "admin"), "Admin profile visibility failed.");
    // Asking to write the current role exercises the column grant without ever elevating a live account.
    denied(await data("profiles", a, { id: `eq.${a.id}` }, "PATCH", { role: "user" }), "The role column must be read-only");
    console.log("PASS: three password sign-ins, default roles, profile isolation, admin visibility and role protection.");

    for (const [table, query] of [["profiles", profiles], ["transcripts", fixtures]]) {
      const anonymous = await data(table, null, query);
      check([401, 403].includes(anonymous.status) && anonymous.data?.code === "42501", `Anonymous ${table} access must be denied (HTTP ${anonymous.status}).`);
    }

    writesStarted = true;
    const content = "Generated by the ClearCaption access check.";
    const ids = [];
    for (const actor of sessions) {
      const created = rows(await data("transcripts", actor, { select: "id,owner_id" }, "POST", { title, content }), "Create own transcript");
      check(created.length === 1 && created[0].owner_id === actor.id && created[0].id, "Expected a generated ID and the signed-in owner.");
      ids.push(created[0].id);
    }
    for (const [index, actor] of [a, b].entries()) {
      const own = rows(await data("transcripts", actor, fixtures), "List standard transcripts");
      check(own.length === 1 && own[0].id === ids[index], "Standard list must contain just the owner's fixture.");
    }
    const all = rows(await data("transcripts", admin, fixtures), "List all three synthetic transcripts");
    check(all.length === 3 && ids.every((id) => all.some((row) => row.id === id)), "Admin must read every fixture.");
    const bFixture = { id: `eq.${ids[1]}`, ...fixtures };
    if (app) {
      // Exercise a real second page. Every synthetic row carries this run's cleanup title.
      const extra = Array.from({ length: 25 }, () => ({ title, content }));
      const seeded = await data("transcripts", a, { select: "id" }, "POST", extra);
      check(rows(seeded, "Create pagination fixtures").length === extra.length, "Pagination fixture count differs.");
      await verifyApp(app, a, b, admin, ids[1], title, requestId);
    }
    noRows(await data("transcripts", a, bFixture), "User A must not read user B's fixture by ID.");
    denied(await data("transcripts", a, {}, "POST", { title, content, owner_id: b.id }), "Creating under another owner must fail");
    denied(await data("transcripts", a, { id: `eq.${ids[0]}` }, "PATCH", { owner_id: b.id }), "Updating ownership must fail");
    for (const actor of [a, admin]) {
      noRows(await data("transcripts", actor, bFixture, "PATCH", { content: "Unexpected write" }), "Cross-user updates must leave the fixture unchanged.");
      noRows(await data("transcripts", actor, bFixture, "DELETE"), "Cross-user deletion must leave the fixture intact.");
    }
    const protectedRows = rows(await data("transcripts", b, { ...bFixture, select: "owner_id,content" }), "Re-read protected fixture");
    check(protectedRows.length === 1 && protectedRows[0].owner_id === b.id && protectedRows[0].content === content, "User B's fixture was changed.");
    const changed = rows(await data("transcripts", b, { ...bFixture, select: "content" }, "PATCH", { content: "Updated by owner" }), "Owner update");
    check(changed.length === 1 && changed[0].content === "Updated by owner", "Owner update failed.");
    const removed = rows(await data("transcripts", b, bFixture, "DELETE"), "Owner delete");
    check(removed.length === 1 && removed[0].id === ids[1], "Owner delete failed.");
    console.log("PASS: anonymous denial, owner CRUD, isolation by ID and list, immutable ownership and admin read-only cross-user access.");
  } finally {
    // Attempt every cleanup even when an earlier assertion, cleanup or sign-out fails.
    const cleanupErrors = [];
    for (const actor of sessions) {
      if (writesStarted) {
        const filters = [fixtures];
        if (app && actor === sessions[0]) {
          // This row can be renamed, so clean it by its immutable request identifier too.
          filters.push({ client_request_id: `eq.${requestId}` });
        }
        for (const filter of filters) {
          try {
            rows(await data("transcripts", actor, { ...filter, owner_id: `eq.${actor.id}` }, "DELETE"), "Fixture cleanup failed");
          } catch {
            cleanupErrors.push("fixture cleanup");
          }
        }
      }
      try {
        const logout = await request("/auth/v1/logout", { method: "POST", token: actor.token, query: { scope: "local" } });
        check(logout.status >= 200 && logout.status < 300, "Session sign-out failed.");
      } catch {
        cleanupErrors.push("session sign-out");
      }
    }
    if (cleanupErrors.length) {
      console.error(`Verification cleanup needs attention: ${[...new Set(cleanupErrors)].join(", ")}. Run fixture title: ${title}`);
      process.exitCode = 1;
    }
  }
}

verify().catch((error) => {
  // Deliberately omit response bodies, credentials, account identifiers and request headers.
  console.error(`Access verification failed: ${error instanceof TypeError ? "Invalid configuration or network response" : error.message}`);
  process.exitCode = 1;
});
