import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createClient,
  isKnownTool,
  TOOL_DEFS,
  TOOL_NAMES,
  VERSION,
} from "../src/forward.js";
import type { FetchFn, ToolResult } from "../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "..", "..", "..", "harness", "fixtures", "proofslip-tools-original.json");

function skipWithoutFixture(t: { skip: (msg?: string) => void }): boolean {
  if (!existsSync(FIXTURE)) {
    t.skip("parity fixture not present (in-tree repro)");
    return true;
  }
  return false;
}

interface RecordedCall {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body?: string;
}

function fakeFetch(responder: (call: RecordedCall) => { status: number; body: string }) {
  const calls: RecordedCall[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    const call: RecordedCall = {
      url,
      method: init?.method,
      headers: init?.headers ?? {},
      body: init?.body,
    };
    calls.push(call);
    const r = responder(call);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: () => null },
      text: async () => r.body,
    };
  };
  return { calls, fetchFn };
}

function firstText(result: ToolResult): string {
  const content = result.content as { type: string; text: string }[];
  return content[0].text;
}

/** Ruling 1 (extended fleet-wide 2026-11-15): parameter descriptions
 * added at remediation are stripped for the registration comparison;
 * everything else is compared exactly. */
function stripDescriptions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripDescriptions);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "description" && typeof v === "string") continue;
      out[k] = stripDescriptions(v);
    }
    return out;
  }
  return value;
}

describe("surface", () => {
  it("serves exactly the captured fixture tools, verbatim", (t) => {
    if (skipWithoutFixture(t)) return;
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));
    assert.deepEqual(stripDescriptions(TOOL_DEFS), stripDescriptions(fixture.tools));
  });

  it("knows its 4 tools and its version", () => {
    assert.deepEqual(TOOL_NAMES, [
      "create_receipt",
      "verify_receipt",
      "check_status",
      "signup",
    ]);
    assert.ok(isKnownTool("signup"));
    assert.ok(!isKnownTool("delete_everything"));
    assert.equal(VERSION, "0.1.0");
  });
});

describe("documented REST routes", () => {
  it("create_receipt POSTs the arguments to /v1/receipts with the Bearer key", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '{"id":"r_1"}' }));
    const client = createClient({ fetchFn, env: { PROOFSLIP_API_KEY: "key-42" } });
    const result = await client.callTool("create_receipt", {
      amount: 1200,
      currency: "USD",
      merchant: "Cafe",
    });
    assert.equal(result.isError, undefined);
    assert.equal(firstText(result), '{"id":"r_1"}');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://proofslip.ai/v1/receipts");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].headers["Authorization"], "Bearer key-42");
    assert.deepEqual(JSON.parse(calls[0].body ?? "{}"), {
      amount: 1200,
      currency: "USD",
      merchant: "Cafe",
    });
  });

  it("check_status GETs /v1/receipts/<id>/status with the key", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '{"status":"batched"}' }));
    const client = createClient({ fetchFn, env: { PROOFSLIP_API_KEY: "key-42" } });
    const result = await client.callTool("check_status", { receipt_id: "r 1/x" });
    assert.equal(firstText(result), '{"status":"batched"}');
    assert.equal(calls[0].url, "https://proofslip.ai/v1/receipts/r%201%2Fx/status");
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[0].headers["Authorization"], "Bearer key-42");
  });

  it("verify_receipt GETs /v1/verify/<id> and never sends a key", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '{"valid":true}' }));
    const client = createClient({ fetchFn, env: { PROOFSLIP_API_KEY: "key-42" } });
    const result = await client.callTool("verify_receipt", { receipt_id: "r_1" });
    assert.equal(firstText(result), '{"valid":true}');
    assert.equal(calls[0].url, "https://proofslip.ai/v1/verify/r_1");
    assert.equal(calls[0].headers["Authorization"], undefined);
  });

  it("signup POSTs to /v1/auth/signup without a key", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: '{"api_key":"new"}' }));
    const client = createClient({ fetchFn, env: {} });
    const result = await client.callTool("signup", {
      email: "a@example.com",
      password: "pw",
    });
    assert.equal(firstText(result), '{"api_key":"new"}');
    assert.equal(calls[0].url, "https://proofslip.ai/v1/auth/signup");
    assert.equal(calls[0].headers["Authorization"], undefined);
  });
});

describe("key handling and failures", () => {
  it("create_receipt fails locally naming PROOFSLIP_API_KEY when it is unset, sending nothing", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const client = createClient({ fetchFn, env: {} });
    const result = await client.callTool("create_receipt", { amount: 1, currency: "USD" });
    assert.equal(result.isError, true);
    assert.match(firstText(result), /^proofreceipt error: PROOFSLIP_API_KEY is not set/);
    assert.equal(calls.length, 0);
  });

  it("check_status also requires the key before any request", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const client = createClient({ fetchFn, env: {} });
    const result = await client.callTool("check_status", { receipt_id: "r_1" });
    assert.equal(result.isError, true);
    assert.equal(calls.length, 0);
  });

  it("a missing receipt_id is a local error, never a fabricated lookup", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const client = createClient({ fetchFn, env: { PROOFSLIP_API_KEY: "k" } });
    const result = await client.callTool("verify_receipt", {});
    assert.equal(result.isError, true);
    assert.match(firstText(result), /receipt_id is required/);
    assert.equal(calls.length, 0);
  });

  it("a non-2xx upstream surfaces as proofreceipt error with the upstream message", async () => {
    const { fetchFn } = fakeFetch(() => ({ status: 401, body: '{"error":"bad key"}' }));
    const client = createClient({ fetchFn, env: { PROOFSLIP_API_KEY: "k" } });
    const result = await client.callTool("check_status", { receipt_id: "r_1" });
    assert.equal(result.isError, true);
    assert.match(firstText(result), /^proofreceipt error: HTTP 401: bad key$/);
  });

  it("a transport failure surfaces as proofreceipt error, never a fabricated receipt", async () => {
    const fetchFn: FetchFn = async () => {
      throw new Error("socket hang up");
    };
    const client = createClient({ fetchFn, env: {} });
    const result = await client.callTool("verify_receipt", { receipt_id: "r_1" });
    assert.equal(result.isError, true);
    assert.match(firstText(result), /request failed: socket hang up/);
  });

  it("PROOFSLIP_API_URL replaces the pinned base URL", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: "{}" }));
    const client = createClient({
      fetchFn,
      env: { PROOFSLIP_API_URL: "https://example.test/api/" },
    });
    await client.callTool("verify_receipt", { receipt_id: "r_9" });
    assert.equal(calls[0].url, "https://example.test/api/v1/verify/r_9");
  });
});
