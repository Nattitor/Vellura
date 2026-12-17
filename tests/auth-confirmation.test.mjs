import test from "node:test";
import assert from "node:assert/strict";
import { importTypeScript } from "./import-typescript.mjs";

const { executeConfirmRegistration, parseConfirmOtpType } = await importTypeScript(
  "utils/auth-confirmation.ts",
);

test("parseConfirmOtpType accepts signup/email and rejects unsupported OTP types", () => {
  assert.equal(parseConfirmOtpType(undefined), "signup");
  assert.equal(parseConfirmOtpType(""), "signup");
  assert.equal(parseConfirmOtpType("signup"), "signup");
  assert.equal(parseConfirmOtpType("EMAIL"), "email");
  assert.equal(parseConfirmOtpType("recovery"), null);
  assert.equal(parseConfirmOtpType("invite"), null);
});

test("blocks confirmation completely when an active session is present and signOutFirst is false", async () => {
  let verifyCalled = false;
  let exchangeCalled = false;
  let signOutCalled = false;

  const result = await executeConfirmRegistration(
    {
      getCurrentUser: async () => ({ id: "user-1", email: "existing@example.com" }),
      signOutLocal: async () => {
        signOutCalled = true;
        return { error: null };
      },
      verifyOtp: async () => {
        verifyCalled = true;
        return { email: "new@example.com", error: null };
      },
      exchangeCodeForSession: async () => {
        exchangeCalled = true;
        return { email: "new@example.com", error: null };
      },
    },
    { tokenHash: "tok_123", type: "signup", signOutFirst: false },
  );

  assert.deepEqual(result, {
    status: "active_session",
    activeEmail: "existing@example.com",
  });
  assert.equal(verifyCalled, false);
  assert.equal(exchangeCalled, false);
  assert.equal(signOutCalled, false);
});

test("signs out existing session first, verifies token_hash, then signs out temporary session so user returns to login", async () => {
  const events = [];

  const result = await executeConfirmRegistration(
    {
      getCurrentUser: async () => ({ id: "user-1", email: "existing@example.com" }),
      signOutLocal: async () => {
        events.push("signOutLocal");
        return { error: null };
      },
      verifyOtp: async ({ tokenHash, type }) => {
        events.push(`verifyOtp:${type}:${tokenHash}`);
        return { email: "new@example.com", error: null };
      },
      exchangeCodeForSession: async () => {
        events.push("exchangeCodeForSession");
        return { email: null, error: null };
      },
    },
    { tokenHash: "tok_abc", type: "signup", signOutFirst: true },
  );

  assert.deepEqual(result, {
    status: "confirmed",
    confirmedEmail: "new@example.com",
  });
  assert.deepEqual(events, [
    "signOutLocal",
    "verifyOtp:signup:tok_abc",
    "signOutLocal",
  ]);
});

test("fails closed if closing the active session fails and never calls verifyOtp", async () => {
  let verifyCalled = false;

  const result = await executeConfirmRegistration(
    {
      getCurrentUser: async () => ({ id: "user-1", email: "existing@example.com" }),
      signOutLocal: async () => ({ error: "network_error" }),
      verifyOtp: async () => {
        verifyCalled = true;
        return { email: "new@example.com", error: null };
      },
      exchangeCodeForSession: async () => ({ email: null, error: null }),
    },
    { tokenHash: "tok_abc", type: "signup", signOutFirst: true },
  );

  assert.deepEqual(result, {
    status: "active_session",
    activeEmail: "existing@example.com",
  });
  assert.equal(verifyCalled, false);
});

test("supports PKCE code fallback when no session is active and signs out temporary session after exchange", async () => {
  const events = [];

  const result = await executeConfirmRegistration(
    {
      getCurrentUser: async () => null,
      signOutLocal: async () => {
        events.push("signOutLocal");
        return { error: null };
      },
      verifyOtp: async () => {
        events.push("verifyOtp");
        return { email: null, error: null };
      },
      exchangeCodeForSession: async (code) => {
        events.push(`exchange:${code}`);
        return { email: "pkce@example.com", error: null };
      },
    },
    { code: "pkce_code_999" },
  );

  assert.deepEqual(result, {
    status: "confirmed",
    confirmedEmail: "pkce@example.com",
  });
  assert.deepEqual(events, ["exchange:pkce_code_999", "signOutLocal"]);
});

test("returns invalid_or_expired for missing tokens or rejected verification", async () => {
  const missing = await executeConfirmRegistration(
    {
      getCurrentUser: async () => null,
      signOutLocal: async () => ({ error: null }),
      verifyOtp: async () => ({ email: null, error: null }),
      exchangeCodeForSession: async () => ({ email: null, error: null }),
    },
    {},
  );
  assert.equal(missing.status, "invalid_or_expired");

  const expired = await executeConfirmRegistration(
    {
      getCurrentUser: async () => null,
      signOutLocal: async () => ({ error: null }),
      verifyOtp: async () => ({ email: null, error: "Token has expired" }),
      exchangeCodeForSession: async () => ({ email: null, error: null }),
    },
    { tokenHash: "expired_tok", type: "signup" },
  );
  assert.deepEqual(expired, {
    status: "invalid_or_expired",
    reason: "Token has expired",
  });
});
