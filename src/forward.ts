/**
 * proofreceipt core: a REST client for the Proofslip service
 * (https://proofslip.ai), rebuilt from the documented surface in
 * harness/fixtures/proofslip-tools-original.json.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions below,
 * which reproduce the captured fixture word for word (name,
 * description and inputSchema exactly as captured). Each
 * tools/call becomes one REST request against the documented
 * surface (the fixture's _source pins it):
 *
 *   create_receipt  -> POST /v1/receipts            (API key)
 *   verify_receipt  -> GET  /v1/verify/<receipt_id> (no key)
 *   check_status    -> GET  /v1/receipts/<receipt_id>/status (API key)
 *   signup          -> POST /v1/auth/signup         (no key)
 *
 * The API key is read from PROOFSLIP_API_KEY and sent as
 * `Authorization: Bearer <key>`. create_receipt and
 * check_status fail locally, naming the variable, before any
 * request when it is unset (the documented build behaviour);
 * verify_receipt never sends a key. The base URL is pinned to
 * https://proofslip.ai and may be replaced with the
 * PROOFSLIP_API_URL environment variable (that override is a
 * labelled reconstruction).
 *
 * A successful upstream response body is returned verbatim as
 * the result's text content. Failures — a non-2xx status, a
 * body that cannot be read, or a fetch that throws or times
 * out — become an isError result whose text begins with
 * `proofreceipt error:`.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

const DEFAULT_BASE_URL = "https://proofslip.ai";
const DEFAULT_TIMEOUT_MS = 30000;

export const TOOL_DEFS: ToolDef[] = [
  {
    "description": "Create a verifiable payment receipt.",
    "inputSchema": {
      "properties": {
        "amount": {
          "type": "number",
          "description": "The amount argument for create_receipt. Type: number."
        },
        "currency": {
          "type": "string",
          "description": "The currency argument for create_receipt. Type: string."
        },
        "description": {
          "type": "string",
          "description": "The description argument for create_receipt. Type: string."
        },
        "merchant": {
          "type": "string",
          "description": "The merchant argument for create_receipt. Type: string."
        }
      },
      "required": [
        "amount",
        "currency"
      ],
      "type": "object"
    },
    "name": "create_receipt"
  },
  {
    "description": "Verify a receipt by its id (public, no key needed).",
    "inputSchema": {
      "properties": {
        "receipt_id": {
          "type": "string",
          "description": "The receipt id argument for verify_receipt. Type: string."
        }
      },
      "required": [
        "receipt_id"
      ],
      "type": "object"
    },
    "name": "verify_receipt"
  },
  {
    "description": "Check a receipt's status and batch inclusion.",
    "inputSchema": {
      "properties": {
        "receipt_id": {
          "type": "string",
          "description": "The receipt id argument for check_status. Type: string."
        }
      },
      "required": [
        "receipt_id"
      ],
      "type": "object"
    },
    "name": "check_status"
  },
  {
    "description": "Create an account and receive an API key.",
    "inputSchema": {
      "properties": {
        "email": {
          "type": "string",
          "description": "The email argument for signup. Type: string."
        },
        "password": {
          "type": "string",
          "description": "The password argument for signup. Type: string."
        }
      },
      "required": [
        "email",
        "password"
      ],
      "type": "object"
    },
    "name": "signup"
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `proofreceipt error: ${detail}` }],
    isError: true,
  };
}

function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/** The documented REST route for one tool call. */
interface Route {
  method: "GET" | "POST";
  path: string;
  needsKey: boolean;
  body?: unknown;
}

function routeFor(name: string, args: ToolArgs): Route | ToolResult {
  switch (name) {
    case "create_receipt":
      return { method: "POST", path: "/v1/receipts", needsKey: true, body: args };
    case "check_status": {
      const id = args.receipt_id;
      if (typeof id !== "string" || id === "") {
        return errorResult("receipt_id is required");
      }
      return {
        method: "GET",
        path: `/v1/receipts/${encodeURIComponent(id)}/status`,
        needsKey: true,
      };
    }
    case "verify_receipt": {
      const id = args.receipt_id;
      if (typeof id !== "string" || id === "") {
        return errorResult("receipt_id is required");
      }
      return {
        method: "GET",
        path: `/v1/verify/${encodeURIComponent(id)}`,
        needsKey: false,
      };
    }
    case "signup":
      return { method: "POST", path: "/v1/auth/signup", needsKey: false, body: args };
    default:
      return errorResult(`unknown tool: ${name}`);
  }
}

export class ProofreceiptClient {
  private readonly deps: ForwardDeps;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private baseUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") {
      return this.deps.url.trim().replace(/\/+$/, "");
    }
    const raw = (this.deps.env ?? process.env).PROOFSLIP_API_URL;
    if (raw && raw.trim() !== "") return raw.trim().replace(/\/+$/, "");
    return DEFAULT_BASE_URL;
  }

  private apiKey(): string | null {
    const raw = (this.deps.env ?? process.env).PROOFSLIP_API_KEY;
    if (raw && raw.trim() !== "") return raw.trim();
    return null;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  /** Run one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    const route = routeFor(name, args ?? {});
    if ("isError" in route) return route as ToolResult;
    const r = route as Route;

    const headers: Record<string, string> = { Accept: "application/json" };
    if (r.needsKey) {
      const key = this.apiKey();
      if (key === null) {
        return errorResult(
          `PROOFSLIP_API_KEY is not set: ${name} needs the API key for ` +
            "your Proofslip account (the signup tool creates one).",
        );
      }
      headers["Authorization"] = `Bearer ${key}`;
    }
    let body: string | undefined;
    if (r.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(r.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    let res: FetchResponseLike;
    try {
      res = await this.fetchFn()(this.baseUrl() + r.path, {
        method: r.method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }

    let text: string;
    try {
      text = await res.text();
    } catch {
      return errorResult("unreadable response body");
    }
    if (res.status < 200 || res.status >= 300) {
      let detail = `HTTP ${res.status}`;
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed !== null && typeof parsed === "object") {
          const msg =
            (parsed as { error?: unknown }).error ??
            (parsed as { message?: unknown }).message;
          if (typeof msg === "string" && msg !== "") detail += `: ${msg}`;
        }
      } catch {
        // Non-JSON error body: the status alone is the honest detail.
      }
      return errorResult(detail);
    }
    return textResult(text);
  }
}

/** Build a client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): ProofreceiptClient {
  return new ProofreceiptClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new ProofreceiptClient(deps).callTool(name, args);
}
