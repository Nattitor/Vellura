import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importTypeScript } from "./import-typescript.mjs";

const actions = await importTypeScript("app/actions/auth.ts", {
  "next/cache": "export const revalidatePath = (...args) => globalThis.__deletionState.revalidated.push(args);",
  "next/navigation": "export const redirect = () => { throw Error('unexpected redirect'); };",
  "next/headers": "export const headers = async () => new Headers();",
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__deletionClient;",
});
const { getAccountCopy } = await importTypeScript("utils/i18n/account-copy.ts");

function fixture({ authenticated = true, authError = null, rpcError = null, rpcThrows = false, signOutThrows = false } = {}) {
  const state = { rpc: 0, mutations: 0, signOut: 0, revalidated: [] };
  globalThis.__deletionState = state;
  globalThis.__deletionClient = {
    auth: {
      getUser: async () => ({ data: { user: authenticated ? { id: "current-user" } : null }, error: authError }),
      signOut: async () => { state.signOut++; if (signOutThrows) throw Error("cookie cleanup failed"); return { error: null }; },
    },
    rpc: async (name, ...args) => { assert.equal(name, "delete_own_account"); assert.equal(args.length, 0); state.rpc++; if (rpcThrows) throw Error("raw SQL secret"); return { error: rpcError }; },
    from: () => { state.mutations++; throw Error("partial mutation forbidden"); },
  };
  return state;
}

test("missing/failed/throwing RPC fails closed without mutation, signout or invalidation", async () => {
  for (const settings of [
    { rpcError: { code: "PGRST202", message: "raw SQL function missing" } },
    { rpcError: { code: "42501", message: "raw SQL permission denied" } },
    { rpcThrows: true },
  ]) {
    const state = fixture(settings);
    assert.deepEqual(await actions.deleteOwnAccount(), { success: false, accountDeleted: false, error: "ACCOUNT_DELETION_FAILED" });
    assert.equal(state.rpc, 1); assert.equal(state.mutations, 0); assert.equal(state.signOut, 0); assert.deepEqual(state.revalidated, []);
  }
});

test("unauthenticated and auth-error requests never reach the RPC", async () => {
  for (const settings of [{ authenticated: false }, { authError: { message: "expired" } }]) {
    const state = fixture(settings);
    assert.equal((await actions.deleteOwnAccount()).error, "NOT_SIGNED_IN");
    assert.equal(state.rpc, 0); assert.equal(state.mutations, 0); assert.equal(state.signOut, 0);
  }
});

test("successful RPC alone permits signout, revalidation and explicit accountDeleted true", async () => {
  for (const signOutThrows of [false, true]) {
    const state = fixture({ signOutThrows });
    assert.deepEqual(await actions.deleteOwnAccount(), { success: true, accountDeleted: true });
    assert.equal(state.rpc, 1); assert.equal(state.signOut, 1); assert.equal(state.mutations, 0);
    assert.deepEqual(state.revalidated, [["/", "layout"]]);
  }
});

test("delete UI requires explicit deletion proof and uses safe localized errors", async () => {
  const source = await readFile(new URL("../components/dashboard/AccountSecurityForm.tsx", import.meta.url), "utf8");
  assert.match(source, /res\?\.accountDeleted !== true/);
  assert.doesNotMatch(source, /toast\.error\(res\.error/);
  for (const language of ["Spanish", "English", "French", "Portuguese"]) {
    assert.ok(getAccountCopy(language).deletionFailed.length > 20);
    assert.ok(getAccountCopy(language).notSignedIn.length > 10);
  }
});

test.after(() => { delete globalThis.__deletionState; delete globalThis.__deletionClient; });
