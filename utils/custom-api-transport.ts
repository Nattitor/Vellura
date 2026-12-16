import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6"); // Special-purpose, including Teredo and benchmarking.
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6"); // 6to4 can encode a private IPv4 destination.
blocked.addSubnet("3fff::", 20, "ipv6"); // Documentation.

export function isPublicIPAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && globalV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

type Address = { address: string; family: number };
type Lookup = (hostname: string, options: { all: true; verbatim: true }) => Promise<Address[]>;

export async function resolvePublicAddresses(hostname: string, lookup: Lookup = dnsLookup): Promise<Address[]> {
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  // Reject mixed answers too. Never fall back from a public address to a private one.
  if (!addresses.length || addresses.some((entry) => !isPublicIPAddress(entry.address) || isIP(entry.address) !== entry.family)) {
    throw new Error("La API debe resolver únicamente a direcciones IP públicas.");
  }
  return addresses;
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new Error("Request aborted"));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function createDecompressor(encodingHeader: string | string[] | undefined) {
  const raw = Array.isArray(encodingHeader) ? encodingHeader.join(",") : encodingHeader;
  const encoding = raw?.trim().toLowerCase() ?? "";
  if (!encoding || encoding === "identity") return null;
  if (encoding === "gzip" || encoding === "x-gzip") return createGunzip();
  if (encoding === "deflate") return createInflate();
  if (encoding === "br") return createBrotliDecompress();
  throw new Error(`Compresión no soportada por la API personalizada (${encoding}).`);
}

/**
 * Server-only fetch for a user-selected origin. DNS is validated AND pinned to
 * this TLS connection (a preflight check followed by normal fetch is unsafe).
 * No redirects, proxies, local addresses, cookies or platform credentials.
 * Supports bounded streaming decompression (gzip, deflate, br) so endpoints
 * behind Cloudflare/NVIDIA/LiteLLM work while defending against zip-bombs.
 */
export function createCustomAPIFetch(baseURL: string, dependencies: {
  lookup?: Lookup;
  request?: typeof httpsRequest;
} = {}): typeof fetch {
  const base = new URL(baseURL);
  const paths = new Set([`${base.pathname.replace(/\/$/, "")}/models`, `${base.pathname.replace(/\/$/, "")}/chat/completions`]);
  return async (input, init) => {
    const source = input instanceof Request ? input : null;
    const target = new URL(source ? source.url : String(input));
    if (target.protocol !== "https:" || target.origin !== base.origin || target.username || target.password || target.hash || !paths.has(target.pathname)) {
      throw new Error("La petición salió de los endpoints permitidos de la API personalizada.");
    }
    const method = (init?.method ?? source?.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "POST") throw new Error("Método no permitido para la API personalizada.");
    const signal = AbortSignal.any([
      AbortSignal.timeout(180_000),
      ...(init?.signal ? [init.signal] : source ? [source.signal] : []),
    ]);
    signal.throwIfAborted();
    const addresses = await withAbort(resolvePublicAddresses(target.hostname, dependencies.lookup), signal);
    signal.throwIfAborted();
    const headers = new Headers(init?.headers ?? source?.headers);
    headers.set("host", target.host);
    headers.set("accept-encoding", "gzip, deflate, br");
    headers.delete("cookie");
    headers.delete("proxy-authorization");
    const body = init?.body ?? (source?.body ? new Uint8Array(await source.arrayBuffer()) : null);
    if (body !== null && typeof body !== "string" && !(body instanceof Uint8Array)) {
      throw new Error("La API personalizada solo admite cuerpos JSON.");
    }
    if (body && Buffer.byteLength(body) > 1_048_576) throw new Error("La petición a la API personalizada es demasiado grande.");
    const send = dependencies.request ?? httpsRequest;
    return new Promise<Response>((resolve, reject) => {
      const request = send(target, {
        method,
        headers: Object.fromEntries(headers.entries()),
        signal,
        agent: false,
        // TLS still verifies the ORIGINAL hostname, while the socket only uses
        // these validated addresses. There is no second, untrusted DNS lookup.
        servername: target.hostname,
        lookup: (_hostname, options, callback) => {
          const matching = addresses.filter((item) => !options.family || item.family === options.family);
          if (!matching.length) { callback(new Error("No hay IP pública de esa familia."), "", 0); return; }
          if (options.all) callback(null, matching);
          else callback(null, matching[0].address, matching[0].family);
        },
      }, (message) => {
        const status = message.statusCode ?? 502;
        if (status < 200 || status > 599) {
          message.destroy(); reject(new Error("Respuesta HTTP inválida de la API personalizada.")); return;
        }
        if (status >= 300 && status < 400) {
          message.destroy();
          reject(new Error("La API personalizada no puede redirigir peticiones."));
          return;
        }
        let decompressor: ReturnType<typeof createDecompressor>;
        try {
          decompressor = createDecompressor(message.headers["content-encoding"]);
        } catch (err) {
          message.destroy();
          reject(err);
          return;
        }

        const responseHeaders = new Headers();
        for (const [key, value] of Object.entries(message.headers)) {
          if (value !== undefined) responseHeaders.set(key, Array.isArray(value) ? value.join(", ") : value);
        }
        const maxBytes = 8 * 1024 * 1024;
        if (Number(responseHeaders.get("content-length")) > maxBytes) {
          message.destroy(); reject(new Error("La respuesta de la API personalizada es demasiado grande.")); return;
        }
        if (decompressor) {
          responseHeaders.delete("content-encoding");
          responseHeaders.delete("content-length");
        }
        if (status === 204 || status === 205) { message.resume(); resolve(new Response(null, { status, headers: responseHeaders })); return; }

        const decodedNodeStream = decompressor ? message.pipe(decompressor) : message;
        if (decompressor) {
          message.on("error", (err) => decompressor.destroy(err));
        }

        let received = 0;
        const stream = (Readable.toWeb(decodedNodeStream) as ReadableStream<Uint8Array>).pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            received += chunk.byteLength;
            if (received > maxBytes) {
              const err = new Error("La respuesta de la API personalizada es demasiado grande.");
              controller.error(err);
              decompressor?.destroy(err);
              message.destroy();
              return;
            }
            controller.enqueue(chunk);
          },
        }));
        resolve(new Response(stream, { status, headers: responseHeaders }));
      });
      request.on("error", reject);
      request.end(body ?? undefined);
    });
  };
}
