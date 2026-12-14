import type { Config, Context } from "@netlify/edge-functions";
import { getStore } from "https://esm.sh/@netlify/blobs@8.1.2";

const STORE_NAME = "couple-memory-cloud";
const STATE_KEY = "data/main-state";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export default async (req: Request, _context: Context) => {
  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") || "status";
    const store = getStore({ name: STORE_NAME, consistency: "strong" });

    if (req.method === "GET" && action === "status") {
      return jsonResponse({ cloudAvailable: true });
    }

    if (req.method === "GET" && action === "pull") {
      const record = (await store.get(STATE_KEY, { type: "json" })) as {
        updatedAt?: number;
        state?: unknown;
      } | null;
      return jsonResponse({
        ok: true,
        updatedAt: record?.updatedAt || 0,
        state: record?.state || null,
      });
    }

    if (req.method === "POST" && action === "push") {
      const body = (await req.json()) as { state?: unknown };
      if (!body?.state) {
        return jsonResponse({ error: "缺少同步資料" }, 400);
      }
      const updatedAt = Date.now();
      await store.setJSON(STATE_KEY, {
        updatedAt,
        state: body.state,
      });
      return jsonResponse({ ok: true, updatedAt });
    }

    return jsonResponse({ error: "不支援的操作" }, 400);
  } catch (err) {
    console.error("Sync edge function error:", err);
    return jsonResponse(
      { error: "雲端同步服務暫時發生錯誤", detail: err instanceof Error ? err.message : String(err) },
      500
    );
  }
};

export const config: Config = {
  path: "/api/sync",
};
