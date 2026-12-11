/**
 * hazpack core: a forwarding client for the hosted
 * MCP server at https://fortitude21.com/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://fortitude21.com/mcp
 * and may be replaced with the HAZPACK_MCP_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `hazpack error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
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

export const DEFAULT_ENDPOINT_URL = "https://fortitude21.com/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/fortitude21-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "un_number_packaging",
    "title": "UN number to permitted UN packaging",
    "description": "Look up a dangerous goods UN number (or substance name) in ADR 2025 Table A and its packing instructions. Returns class, packing group, limited quantity, UN mark level and, for each container type (jerrican, drum, IBC, composite), the UN codes allowed and the largest size in litres. Covers 157 UN numbers of liquids. A substance name matching more than one entry returns the candidate UN numbers instead of an answer: call again with un= set to one of them.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "un": {
          "type": "string",
          "description": "UN number, e.g. \"1203\" or \"UN 1203\""
        },
        "name": {
          "type": "string",
          "description": "Substance name instead of a UN number, e.g. \"acetone\""
        }
      }
    }
  },
  {
    "name": "decode_un_packaging_mark",
    "title": "Decode a UN packaging mark",
    "description": "Read a UN packaging mark part by part (packaging code, performance level, density or gross mass, test pressure, year, state, maker; IBC, large packaging, salvage and reconditioned marks too). Add a UN number to check whether the container may carry that substance under ADR 2025. Reads a mark with or without the \"UN\" prefix, and a bare code such as 3H1. If the user has not read the mark off the container, ask them for it rather than passing a description of the container.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "mark": {
          "type": "string",
          "description": "The mark as printed, e.g. \"UN 3H1/Y1.9/150/26/D/BAM 12345\""
        },
        "un": {
          "type": "string",
          "description": "Optional UN number to check the mark against"
        }
      },
      "required": [
        "mark"
      ]
    }
  },
  {
    "name": "ibc_inspection_dates",
    "title": "IBC test and inspection due dates",
    "description": "Work out an IBC's next leakproofness test, 2.5-year and 5-year inspections, the last month it may be filled and (UN/ADR, plastic and composite IBCs) the end of its five-year life. Dates as MM/YYYY, \"March 2024\" or YYYY-MM. Needs made, or a mark it can read the month of manufacture from.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "mark": {
          "type": "string",
          "description": "The IBC UN mark; code and month of manufacture are read from it"
        },
        "code": {
          "type": "string",
          "description": "IBC code, e.g. 31HA1, if no mark"
        },
        "made": {
          "type": "string",
          "description": "Month of manufacture"
        },
        "leak": {
          "type": "string",
          "description": "Month of the last leakproofness test"
        },
        "insp": {
          "type": "string",
          "description": "Month of the last inspection"
        },
        "repair": {
          "type": "string",
          "description": "Month of the last repair"
        },
        "bottle": {
          "type": "string",
          "description": "Month the inner receptacle was replaced (remanufactured composite IBCs)"
        },
        "regime": {
          "type": "string",
          "enum": [
            "un",
            "us"
          ],
          "description": "un (UN Model Regulations and ADR, default) or us (49 CFR 180.352)"
        }
      }
    }
  },
  {
    "name": "adr_1000_points",
    "title": "ADR 1.1.3.6 small-load points",
    "description": "Total the ADR 1.1.3.6 points for a vehicle load and say whether it stays within the small-load exemption (1,000 points, or the quantity limit for one transport category), and what still applies. Covers 92 UN numbers. If any line cannot be read the whole load is refused, never totalled without it. A UN number with entries in more than one transport category needs packing_group; the response lists them.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "lines": {
          "type": "array",
          "description": "One item per substance",
          "items": {
            "type": "object",
            "properties": {
              "un": {
                "type": "string",
                "description": "UN number, e.g. \"1203\""
              },
              "packing_group": {
                "type": "string",
                "enum": [
                  "I",
                  "II",
                  "III"
                ],
                "description": "Packing group from section 14 of the safety data sheet. Needed where the UN number has entries in more than one transport category, such as 1263 paint"
              },
              "quantity_per_package": {
                "type": "number",
                "description": "Litres or kg in each package"
              },
              "packages": {
                "type": "integer",
                "description": "Number of packages",
                "default": 1
              }
            },
            "required": [
              "un",
              "quantity_per_package"
            ]
          }
        }
      },
      "required": [
        "lines"
      ]
    }
  },
  {
    "name": "bund_size",
    "title": "Bund and spill pallet sizing",
    "description": "Apply the secondary containment rule for a country or region to the containers stored together, and return the minimum sump capacity in litres, the rule that governs, and spill pallets that pass. Regions: England, Wales, Scotland, Northern Ireland, Ireland, Germany, France, Netherlands, Spain, United States, Canada, Australia, New Zealand, Singapore, Japan, or world. Needs at least one container count (drums, ibcs, small or other). An uncovered region returns the 16 region codes to choose from.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "region": {
          "type": "string",
          "description": "e.g. \"gb-eng\", \"England\", \"us\", \"Texas\", \"Germany\""
        },
        "liquid": {
          "type": "string",
          "description": "oil (fuel, diesel, petrol), flam (flammable), other (chemicals); waste in the US"
        },
        "drums": {
          "type": "integer",
          "description": "Number of 205-litre drums"
        },
        "ibcs": {
          "type": "integer",
          "description": "Number of 1,000-litre IBCs"
        },
        "small": {
          "type": "integer",
          "description": "Number of smaller containers"
        },
        "smallSize": {
          "type": "number",
          "description": "Litres in each smaller container"
        },
        "other": {
          "type": "integer",
          "description": "Number of other containers"
        },
        "otherSize": {
          "type": "number",
          "description": "Litres in each other container"
        },
        "mode": {
          "type": "string",
          "enum": [
            "bund",
            "tray"
          ],
          "description": "bund (default) or tray"
        }
      }
    }
  },
  {
    "name": "jerry_can_quantity",
    "title": "Water or fuel quantity in jerry cans",
    "description": "Work out how much water (people x days x litres a day, Sphere and national advice) or fuel (distance and consumption, or hours and consumption, or generator kVA) to hold, with a margin, and how many jerry cans that takes.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "mode": {
          "type": "string",
          "enum": [
            "water",
            "fuel"
          ],
          "description": "water or fuel"
        },
        "scenario": {
          "type": "string",
          "description": "Water: relief, acute, protracted, survival, nl, se, no, fi, dk, de, custom. Fuel: road, overland, marine, generator, agri, direct."
        },
        "people": {
          "type": "number",
          "description": "Water: number of people to supply"
        },
        "days": {
          "type": "number",
          "description": "Number of days to cover"
        },
        "weeks": {
          "type": "number",
          "description": "Number of weeks, if no days"
        },
        "rate": {
          "type": "number",
          "description": "Water, custom scenario: litres a person a day"
        },
        "distance": {
          "type": "number",
          "description": "km (miles with units=us)"
        },
        "consumption": {
          "type": "number",
          "description": "L/100 km (distance) or L/h (time); with units=us, miles per US gallon or US gallons an hour"
        },
        "hours": {
          "type": "number",
          "description": "Fuel: running hours, with consumption in L/h"
        },
        "kva": {
          "type": "number",
          "description": "Fuel, generator scenario: generator rating in kVA"
        },
        "units_n": {
          "type": "number",
          "description": "Vehicles, boats or machines"
        },
        "volume": {
          "type": "number",
          "description": "Litres to hold directly, instead of working it out from a scenario"
        },
        "reserve": {
          "type": "number",
          "description": "Margin in per cent"
        },
        "units": {
          "type": "string",
          "enum": [
            "metric",
            "us"
          ],
          "description": "us for miles and US gallons"
        },
        "load": {
          "type": "number",
          "description": "Generator scenario: load in per cent, with kva"
        },
        "returnTrip": {
          "type": "string",
          "enum": [
            "0",
            "1"
          ],
          "description": "Fuel, overland scenario: 1 to count the return leg"
        },
        "can": {
          "type": "string",
          "description": "A product slug from our range to size in"
        }
      }
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `hazpack error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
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

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class HazpackClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).HAZPACK_MCP_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "hazpack", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): HazpackClient {
  return new HazpackClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new HazpackClient(deps).callTool(name, args);
}
