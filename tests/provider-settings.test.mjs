import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { parseStoredUserKeys, encryptUserKeys } = await importTypeScript("utils/byok.ts");
const actions = await importTypeScript("app/actions/profile.ts", {
  "next/cache": "export const revalidatePath = () => {};",
  "@/utils/supabase/server": "export const createClient = async () => globalThis.__providerSettingsClient;",
});
const originalKey = process.env.BYOK_ENCRYPTION_KEY;
process.env.BYOK_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
const custom = (baseURL = "https://api.example.com/v1", apiKey = "old-custom-secret") => JSON.stringify({ baseURL, apiKey, modelIds: ["private-model"] });
function fixture(stored, { readError = false, authenticated = true } = {}) {
  const state = { stored, writes: 0 };
  globalThis.__providerSettingsClient = {
    auth: { getUser: async () => ({ data: { user: authenticated ? { id: "only-current-user" } : null } }) },
    from: (table) => {
      assert.equal(table, "profiles");
      return {
        select: () => ({ eq: (column, id) => { assert.equal(column, "id"); assert.equal(id, "only-current-user"); return { single: async () => ({ data: readError ? null : { byok_key: state.stored, resume_text: "fake resume" }, error: readError ? { message: "read failed" } : null }) }; } }),
        update: (values) => ({ eq: async (column, id) => { assert.equal(column, "id"); assert.equal(id, "only-current-user"); state.writes++; state.stored = values.byok_key; return { error: null }; } }),
      };
    },
  };
  return state;
}

test("BYOK roundtrips encrypted maps, filters provider IDs and fails closed on corrupt storage", () => {
  const keys = { google: "google-secret", custom: custom() };
  const encrypted = encryptUserKeys(keys);
  assert.ok(encrypted.startsWith("v1:")); assert.ok(!encrypted.includes("google-secret")); assert.deepEqual(parseStoredUserKeys(encrypted, true), keys);
  assert.deepEqual(parseStoredUserKeys('{"google":"own","unknown":"not-a-provider"}'), { google: "own" });
  for (const invalid of ["v1:truncated", "v1:bad:tag:cipher", "[\"wrong-shape\"]", '{"custom":"broken"}']) {
    assert.throws(() => parseStoredUserKeys(invalid, true), /No se pudieron leer/);
  }
  assert.deepEqual(parseStoredUserKeys("legacy-google-key", true), { google: "legacy-google-key" });
});

test("legacy Google settings update preserves encrypted custom/other provider credentials", async () => {
  const state = fixture(encryptUserKeys({ google: "old", openai: "other-secret", custom: custom() }));
  assert.equal((await actions.updateBYOK("new-google-secret")).success, true);
  const keys = parseStoredUserKeys(state.stored, true);
  assert.equal(keys.google, "new-google-secret"); assert.equal(keys.openai, "other-secret"); assert.equal(keys.custom, custom());
  assert.equal(state.writes, 1); assert.ok(!state.stored.includes("secret"));
});

test("custom blank key is reused only for the identical canonical URL", async () => {
  const state = fixture(encryptUserKeys({ google: "preserved", custom: custom() }));
  const same = await actions.updateCustomProvider({ baseURL: "https://API.EXAMPLE.COM/v1/", apiKey: "", modelIds: "new-private" });
  assert.equal(same.success, true); assert.equal(state.writes, 1);
  let keys = parseStoredUserKeys(state.stored, true);
  assert.equal(JSON.parse(keys.custom).apiKey, "old-custom-secret"); assert.equal(keys.google, "preserved");
  for (const changed of ["https://other.example.com/v1", "https://api.example.com/v2"]) {
    assert.ok((await actions.updateCustomProvider({ baseURL: changed, apiKey: "", modelIds: "new-private" })).error);
    assert.equal(state.writes, 1);
  }
  assert.equal((await actions.updateCustomProvider({ baseURL: "https://other.example.com/v1", apiKey: "new-custom-secret", modelIds: "new-private" })).success, true);
  keys = parseStoredUserKeys(state.stored, true); assert.equal(JSON.parse(keys.custom).apiKey, "new-custom-secret");
});

test("auth, corrupt storage, read errors, private URL and malformed credentials prevent writes", async () => {
  for (const settings of [{ readError: true }, { authenticated: false }]) {
    const state = fixture("", settings);
    assert.ok((await actions.updateProviderKey("google", "new")).error); assert.equal(state.writes, 0);
  }
  const state = fixture("v1:corrupt");
  assert.ok((await actions.updateProviderKey("google", "new")).error);
  assert.ok((await actions.updateCustomProvider({ baseURL: "https://api.example.com/v1", apiKey: "new", modelIds: "m" })).error);
  assert.ok((await actions.updateCustomProvider({ baseURL: "https://127.0.0.1/v1", apiKey: "new", modelIds: "m" })).error);
  assert.ok((await actions.updateCustomProvider({ baseURL: "https://api.example.com", apiKey: "x".repeat(4097), modelIds: "m" })).error);
  assert.ok((await actions.updateProviderKey("__proto__", "new")).error); assert.equal(state.writes, 0);
});

test("profile returns provider flags but neither ciphertext nor plaintext keys; custom can be disconnected", async () => {
  const state = fixture(encryptUserKeys({ custom: custom(), openai: "other-secret" }));
  const profile = await actions.getProfile();
  assert.deepEqual(profile.data.configuredProviders.sort(), ["custom", "openai"]);
  assert.equal(profile.data.byok_key, undefined); assert.ok(!JSON.stringify(profile).includes("secret"));
  assert.equal((await actions.updateProviderKey("custom", "")).success, true);
  assert.deepEqual(parseStoredUserKeys(state.stored, true), { openai: "other-secret" });
});

test.after(() => { delete globalThis.__providerSettingsClient; if (originalKey === undefined) delete process.env.BYOK_ENCRYPTION_KEY; else process.env.BYOK_ENCRYPTION_KEY = originalKey; });
