const STATE_KEY = "data/main-state";
const PHOTO_PREFIX = "photo/";
const PHOTO_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MAX_STATE_BYTES = Math.floor(24.5 * 1024 * 1024);

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function unfoldIcs(raw) {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

function unescapeIcsText(val) {
  return val
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDate(raw) {
  const clean = raw.trim();
  const mDate = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (mDate) {
    return { date: `${mDate[1]}-${mDate[2]}-${mDate[3]}`, time: "", allDay: true };
  }
  const mDateTime = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (mDateTime) {
    const [, y, mo, d, h, mi, s, isUtc] = mDateTime;
    if (isUtc === "Z") {
      const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
      const tw = new Date(dt.getTime() + 8 * 60 * 60 * 1000);
      const yy = tw.getUTCFullYear();
      const mm = String(tw.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(tw.getUTCDate()).padStart(2, "0");
      const hh = String(tw.getUTCHours()).padStart(2, "0");
      const min = String(tw.getUTCMinutes()).padStart(2, "0");
      return { date: `${yy}-${mm}-${dd}`, time: `${hh}:${min}`, allDay: false };
    }
    return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}`, allDay: false };
  }
  return null;
}

function parseIcsEvents(icsText, sourceLabel) {
  const lines = unfoldIcs(icsText);
  const events = [];
  let inEvent = false;
  let cur = {};

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      cur = {};
      continue;
    }
    if (line === "END:VEVENT") {
      inEvent = false;
      const startInfo = cur.DTSTART ? parseIcsDate(cur.DTSTART) : null;
      if (startInfo && cur.SUMMARY) {
        events.push({
          id: `gcal-${cur.UID || `${startInfo.date}-${Math.random().toString(36).slice(2, 8)}`}`,
          title: unescapeIcsText(cur.SUMMARY),
          date: startInfo.date,
          time: startInfo.time,
          location: cur.LOCATION ? unescapeIcsText(cur.LOCATION) : "",
          note: cur.DESCRIPTION ? unescapeIcsText(cur.DESCRIPTION).slice(0, 400) : "",
          source: sourceLabel || "Google 日曆",
          isGoogle: true,
        });
      }
      continue;
    }
    if (!inEvent) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).toUpperCase().split(";")[0];
    if (!cur[key]) cur[key] = line.slice(colonIdx + 1);
  }
  return events;
}

async function handlePhoto(request, env, url) {
  let id = "";
  try {
    id = decodeURIComponent(url.pathname.slice("/api/photo/".length));
  } catch {
    return jsonResponse({ error: "Invalid photo ID" }, 400);
  }
  if (!PHOTO_ID_RE.test(id)) {
    return jsonResponse({ error: "Invalid photo ID" }, 400);
  }

  const key = `${PHOTO_PREFIX}${id}`;

  if (request.method === "GET") {
    const { value, metadata } = await env.COUPLE_KV.getWithMetadata(key, { type: "arrayBuffer" });
    if (!value) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "cache-control": "no-store",
        },
      });
    }
    return new Response(value, {
      status: 200,
      headers: {
        "content-type": metadata?.contentType || "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  }

  if (request.method === "PUT") {
    const rawType = request.headers.get("content-type") || "image/jpeg";
    const contentType = rawType.split(";")[0].trim().toLowerCase() || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return jsonResponse({ error: "Only image content types are allowed" }, 400);
    }
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) {
      return jsonResponse({ error: "Empty photo payload" }, 400);
    }
    if (bytes.byteLength > MAX_PHOTO_BYTES) {
      return jsonResponse({ error: "Photo exceeds 15 MB limit" }, 413);
    }
    await env.COUPLE_KV.put(key, bytes, { metadata: { contentType, bytes: bytes.byteLength } });
    return jsonResponse({ ok: true, id, url: `/api/photo/${id}`, bytes: bytes.byteLength });
  }

  if (request.method === "DELETE") {
    await env.COUPLE_KV.delete(key);
    return jsonResponse({ ok: true, id });
  }

  return jsonResponse({ error: "Method not allowed" }, 405);
}

async function handleSync(request, env, url) {
  const action = url.searchParams.get("action") || "status";

  if (request.method === "GET" && action === "status") {
    return jsonResponse({ cloudAvailable: true, provider: "cloudflare-kv", photoStorage: "kv-binary" });
  }

  if (request.method === "GET" && action === "pull") {
    const raw = await env.COUPLE_KV.get(STATE_KEY);
    if (!raw) {
      return jsonResponse({ ok: true, updatedAt: 0, state: null });
    }
    // Zero-parse fast path keeps large pre-migration blobs well under Workers CPU limits.
    if (raw.startsWith('{"updatedAt":')) {
      return new Response('{"ok":true,' + raw.slice(1), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    }
    const record = JSON.parse(raw);
    return jsonResponse({
      ok: true,
      updatedAt: record?.updatedAt || 0,
      state: record?.state || null,
    });
  }

  if (request.method === "POST" && action === "push") {
    const body = await request.json();
    if (!body?.state) {
      return jsonResponse({ error: "缺少同步資料" }, 400);
    }

    let currentUpdatedAt = 0;
    const existingRaw = await env.COUPLE_KV.get(STATE_KEY);
    if (existingRaw) {
      const prefixMatch = existingRaw.slice(0, 64).match(/^\{"updatedAt":(\d+)/);
      if (prefixMatch) {
        currentUpdatedAt = Number(prefixMatch[1]) || 0;
      } else {
        try {
          currentUpdatedAt = Number(JSON.parse(existingRaw)?.updatedAt) || 0;
        } catch {}
      }
    }

    if (!body.force && typeof body.baseUpdatedAt === "number" && currentUpdatedAt > body.baseUpdatedAt) {
      return jsonResponse({ ok: false, conflict: true, updatedAt: currentUpdatedAt }, 409);
    }

    const updatedAt = Math.max(Date.now(), currentUpdatedAt + 1);
    const serialized = JSON.stringify({ updatedAt, state: body.state });
    const byteLen = serialized.length > 8 * 1024 * 1024 ? new TextEncoder().encode(serialized).byteLength : serialized.length;
    if (byteLen > MAX_STATE_BYTES) {
      return jsonResponse({ error: "Sync payload exceeds 25 MB KV limit; please retry photo offload." }, 413);
    }

    await env.COUPLE_KV.put(STATE_KEY, serialized);
    return jsonResponse({ ok: true, updatedAt, bytes: byteLen });
  }

  return jsonResponse({ error: "不支援的操作" }, 400);
}

async function handleGcal(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "請使用 POST 請求" }, 405);
  }
  const body = await request.json();
  const icsUrl = String(body?.url || "").trim();
  const label = String(body?.label || "Google 日曆").trim();

  if (!icsUrl || !/^https?:\/\//i.test(icsUrl)) {
    return jsonResponse({ error: "請輸入有效的 https:// iCal (.ics) 網址" }, 400);
  }

  const res = await fetch(icsUrl, {
    headers: { "user-agent": "CoupleMemoryCalendarSync/1.0" },
  });
  if (!res.ok) {
    return jsonResponse(
      { error: `無法讀取日曆網址（HTTP ${res.status}），請確認是否貼上正確的 Google 日曆 iCal 私密網址` },
      400
    );
  }

  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) {
    return jsonResponse({ error: "此網址回傳的內容不是有效的 iCal (.ics) 日曆格式" }, 400);
  }

  const events = parseIcsEvents(text, label);
  return jsonResponse({ ok: true, count: events.length, events });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/photo/")) {
        return await handlePhoto(request, env, url);
      }
      if (url.pathname === "/api/sync") {
        return await handleSync(request, env, url);
      }
      if (url.pathname === "/api/gcal") {
        return await handleGcal(request);
      }
      // Serve static files from ./public
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(JSON.stringify({ event: "worker_error", path: url.pathname, message: String(err) }));
      return jsonResponse(
        { error: "伺服器暫時發生錯誤", detail: err instanceof Error ? err.message : String(err) },
        500
      );
    }
  },
};
