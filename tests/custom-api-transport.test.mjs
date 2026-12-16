import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { isPublicIPAddress, resolvePublicAddresses, createCustomAPIFetch } from "../utils/custom-api-transport.ts";

const publicAddresses = [{ address: "8.8.8.8", family: 4 }, { address: "2606:4700:4700::1111", family: 6 }];
const publicLookup = async () => publicAddresses;
const fakeTransport = (inspect, { status = 200, headers = { "content-type": "application/json" }, chunks = [Buffer.from('{"data":[]}')] } = {}) => (url, options, onResponse) => {
  const request = new EventEmitter();
  request.end = (body) => queueMicrotask(() => {
    try {
      inspect?.(url, options, body);
      const message = Readable.from(chunks);
      message.statusCode = status;
      message.headers = headers;
      onResponse(message);
    } catch (error) { request.emit("error", error); }
  });
  return request;
};

test("public address filter rejects private, special-purpose and IPv4-embedded IPv6 addresses", () => {
  for (const ip of ["0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.16.0.1", "192.168.1.1", "192.0.2.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::1", "::ffff:127.0.0.1", "fc00::1", "fe80::1", "2001:db8::1", "2002:7f00:1::", "64:ff9b::7f00:1", "3fff::1", "not-an-ip"]) assert.equal(isPublicIPAddress(ip), false, ip);
  for (const entry of publicAddresses) assert.equal(isPublicIPAddress(entry.address), true);
});

test("mixed DNS answers, empty DNS and family mismatches are rejected", async () => {
  for (const addresses of [[], [...publicAddresses, { address: "127.0.0.1", family: 4 }], [{ address: "8.8.8.8", family: 6 }]]) await assert.rejects(resolvePublicAddresses("api.example.com", async () => addresses), /IP públicas/);
  assert.deepEqual(await resolvePublicAddresses("api.example.com", publicLookup), publicAddresses);
});

test("custom fetch pins verified addresses to TLS, preserves hostname, removes ambient credentials", async () => {
  let lookups = 0, requests = 0;
  const safeFetch = createCustomAPIFetch("https://api.example.com/v1", {
    lookup: async () => { lookups++; return lookups === 1 ? publicAddresses : [{ address: "127.0.0.1", family: 4 }]; },
    request: fakeTransport((url, options, body) => {
      requests++;
      assert.equal(url.href, "https://api.example.com/v1/chat/completions");
      assert.equal(options.servername, "api.example.com"); assert.equal(options.agent, false);
      assert.equal(options.headers.host, "api.example.com"); assert.equal(options.headers.authorization, "Bearer own-key");
      assert.equal(options.headers.cookie, undefined); assert.equal(options.headers["proxy-authorization"], undefined);
      assert.equal(options.headers["accept-encoding"], "gzip, deflate, br"); assert.equal(body, '{"model":"private-id"}');
      options.lookup("api.example.com", { all: true }, (error, addresses) => { assert.ifError(error); assert.deepEqual(addresses, publicAddresses); });
      options.lookup("api.example.com", { family: 4 }, (error, address, family) => { assert.ifError(error); assert.equal(address, "8.8.8.8"); assert.equal(family, 4); });
    }),
  });
  const response = await safeFetch("https://api.example.com/v1/chat/completions", { method: "POST", body: '{"model":"private-id"}', headers: { Authorization: "Bearer own-key", Cookie: "session=must-not-leak", "Proxy-Authorization": "admin-secret", Host: "localhost" } });
  assert.deepEqual(await response.json(), { data: [] }); assert.equal(lookups, 1); assert.equal(requests, 1);
});

test("cross-origin, traversal, other endpoints, methods and oversized bodies cannot dispatch", async () => {
  let requests = 0;
  const safeFetch = createCustomAPIFetch("https://api.example.com/v1", { lookup: publicLookup, request: fakeTransport(() => requests++) });
  for (const url of ["https://evil.example.com/v1/models", "http://api.example.com/v1/models", "https://api.example.com/v1/../models", "https://api.example.com/v1/files", "https://user:secret@api.example.com/v1/models"]) await assert.rejects(safeFetch(url));
  await assert.rejects(safeFetch("https://api.example.com/v1/models", { method: "DELETE" }));
  await assert.rejects(safeFetch("https://api.example.com/v1/chat/completions", { method: "POST", body: "x".repeat(1_048_577) }), /grande/);
  assert.equal(requests, 0);
});

test("private/rebinding answers never reach the HTTPS request", async () => {
  let requests = 0;
  const safeFetch = createCustomAPIFetch("https://api.example.com/v1", { lookup: async () => [...publicAddresses, { address: "169.254.169.254", family: 4 }], request: fakeTransport(() => requests++) });
  await assert.rejects(safeFetch("https://api.example.com/v1/models")); assert.equal(requests, 0);
});

test("redirects, unsupported compression and invalid HTTP status fail closed", async () => {
  for (const options of [{ status: 302, headers: { location: "http://127.0.0.1/admin" } }, { headers: { "content-encoding": "zstd" } }, { status: 600 }]) {
    const safeFetch = createCustomAPIFetch("https://api.example.com/v1", { lookup: publicLookup, request: fakeTransport(null, options) });
    await assert.rejects(safeFetch("https://api.example.com/v1/models"));
  }
});

test("gzip responses decompress cleanly and still enforce the 8MB decompressed ceiling", async () => {
  const validGzip = gzipSync(Buffer.from('{"data":[{"id":"compressed-model"}]}'));
  const okFetch = createCustomAPIFetch("https://api.example.com/v1", {
    lookup: publicLookup,
    request: fakeTransport(null, { headers: { "content-type": "application/json", "content-encoding": "gzip" }, chunks: [validGzip] }),
  });
  const okRes = await okFetch("https://api.example.com/v1/models");
  assert.deepEqual(await okRes.json(), { data: [{ id: "compressed-model" }] });

  const bombGzip = gzipSync(Buffer.alloc(8 * 1024 * 1024 + 1024));
  const bombFetch = createCustomAPIFetch("https://api.example.com/v1", {
    lookup: publicLookup,
    request: fakeTransport(null, { headers: { "content-encoding": "gzip" }, chunks: [bombGzip] }),
  });
  const bombRes = await bombFetch("https://api.example.com/v1/models");
  await assert.rejects(bombRes.arrayBuffer(), /grande/);
});

test("response streaming has a byte ceiling even without content-length", async () => {
  const safeFetch = createCustomAPIFetch("https://api.example.com/v1", { lookup: publicLookup, request: fakeTransport(null, { chunks: [Buffer.alloc(8 * 1024 * 1024 + 1)] }) });
  const response = await safeFetch("https://api.example.com/v1/models");
  await assert.rejects(response.arrayBuffer(), /grande/);
});

test("abort during DNS returns without dispatching a connection", async () => {
  const controller = new AbortController(); let requests = 0;
  const safeFetch = createCustomAPIFetch("https://api.example.com/v1", { lookup: () => new Promise(() => {}), request: fakeTransport(() => requests++) });
  const response = safeFetch("https://api.example.com/v1/models", { signal: controller.signal });
  controller.abort(); await assert.rejects(response); assert.equal(requests, 0);
});
