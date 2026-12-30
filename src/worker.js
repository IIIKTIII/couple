const STATE_KEY = "data/main-state";
const PHOTO_PREFIX = "photo/";
const PHOTO_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MAX_STATE_BYTES = Math.floor(24.5 * 1024 * 1024);
const BACKUP_CONFIG_KEY = "config/gdrive-backup";
const BACKUP_STATUS_KEY = "meta/gdrive-backup-status";
const GAS_WEBHOOK_RE = /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function arrayBufferToBase64(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x4000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

async function getBackupConfig(env) {
  if (env?.GDRIVE_WEBHOOK_URL && env?.GDRIVE_WEBHOOK_TOKEN) {
    return {
      configured: true,
      source: "env",
      webhookUrl: String(env.GDRIVE_WEBHOOK_URL).trim(),
      secret: String(env.GDRIVE_WEBHOOK_TOKEN).trim(),
    };
  }
  try {
    const raw = await env.COUPLE_KV.get(BACKUP_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.webhookUrl && parsed?.secret) {
        return {
          configured: true,
          source: "kv",
          webhookUrl: String(parsed.webhookUrl).trim(),
          secret: String(parsed.secret).trim(),
        };
      }
    }
  } catch (err) {
    console.error("gdrive_cfg_read_err", String(err));
  }
  return { configured: false, source: "none", webhookUrl: "", secret: "" };
}

async function readBackupStatus(env) {
  const defaults = {
    lastStateBackupAt: 0,
    lastPhotoBackupAt: 0,
    lastError: "",
    lastAttemptAt: 0,
    folderName: "",
  };
  try {
    const raw = await env.COUPLE_KV.get(BACKUP_STATUS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return defaults;
  }
}

async function writeBackupStatus(env, patch) {
  try {
    const current = await readBackupStatus(env);
    const next = { ...current, ...patch };
    await env.COUPLE_KV.put(BACKUP_STATUS_KEY, JSON.stringify(next));
    return next;
  } catch (err) {
    console.error("gdrive_status_write_err", String(err));
    return null;
  }
}

async function postToDriveWebhook(cfg, payload) {
  const res = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: cfg.secret, ...payload }),
    redirect: "follow",
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      "Google Apps Script returned non-JSON — ensure Web App access is set to 'Anyone'"
    );
  }
  if (!res.ok || !parsed?.ok) {
    throw new Error(parsed?.error || `HTTP ${res.status}`);
  }
  return parsed;
}

async function backupStateToDrive(env, stateObj) {
  const cfg = await getBackupConfig(env);
  if (!cfg.configured) return { skipped: true };
  const attemptAt = Date.now();
  try {
    const result = await postToDriveWebhook(cfg, {
      type: "state",
      state: stateObj,
      updatedAt: attemptAt,
    });
    await writeBackupStatus(env, {
      lastStateBackupAt: attemptAt,
      lastAttemptAt: attemptAt,
      lastError: "",
    });
    return { ok: true, lastStateBackupAt: attemptAt, result };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("gdrive_state_backup_err", message);
    await writeBackupStatus(env, {
      lastAttemptAt: attemptAt,
      lastError: message,
    });
    throw err;
  }
}

async function backupPhotoToDrive(env, { id, contentType, bytes }, updateStatusOnSuccess = false) {
  const cfg = await getBackupConfig(env);
  if (!cfg.configured) return { skipped: true };
  const attemptAt = Date.now();
  try {
    const base64 = arrayBufferToBase64(bytes);
    const result = await postToDriveWebhook(cfg, {
      type: "photo",
      id,
      contentType,
      base64,
    });
    if (updateStatusOnSuccess) {
      await writeBackupStatus(env, {
        lastPhotoBackupAt: attemptAt,
        lastAttemptAt: attemptAt,
        lastError: "",
      });
    }
    return { ok: true, id, skipped: Boolean(result.skipped), fileName: result.fileName || "" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("gdrive_photo_backup_err", id, message);
    await writeBackupStatus(env, {
      lastAttemptAt: attemptAt,
      lastError: message,
    });
    throw err;
  }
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

async function handleGdriveBackup(request, env, url) {
  const action = url.searchParams.get("action") || "status";

  if (request.method === "GET" && action === "status") {
    const cfg = await getBackupConfig(env);
    const status = await readBackupStatus(env);
    return jsonResponse({
      configured: cfg.configured,
      source: cfg.source,
      lastStateBackupAt: status.lastStateBackupAt || 0,
      lastPhotoBackupAt: status.lastPhotoBackupAt || 0,
      lastError: status.lastError || "",
      lastAttemptAt: status.lastAttemptAt || 0,
      folderName: status.folderName || "",
    });
  }

  if (request.method === "POST" && action === "config") {
    const body = await request.json();
    if (body?.disable === true) {
      if (env?.GDRIVE_WEBHOOK_URL) {
        return jsonResponse({ error: "Managed via Cloudflare Worker secrets" }, 400);
      }
      await env.COUPLE_KV.delete(BACKUP_CONFIG_KEY);
      return jsonResponse({ ok: true, configured: false });
    }

    const webhookUrl = String(body?.webhookUrl || "").trim();
    const secret = String(body?.secret || "").trim();
    if (!GAS_WEBHOOK_RE.test(webhookUrl)) {
      return jsonResponse(
        { error: "Please enter a valid Google Apps Script Web App /exec URL" },
        400
      );
    }
    if (secret.length < 6) {
      return jsonResponse({ error: "Secret token must be at least 6 characters" }, 400);
    }

    let pingRes;
    try {
      pingRes = await postToDriveWebhook({ webhookUrl, secret }, { type: "ping" });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : String(err) },
        400
      );
    }

    await env.COUPLE_KV.put(
      BACKUP_CONFIG_KEY,
      JSON.stringify({ webhookUrl, secret, updatedAt: Date.now() })
    );

    const folderName = pingRes.folderName || "Couple Memories Backup";
    await writeBackupStatus(env, { folderName, lastError: "", lastAttemptAt: Date.now() });

    let stateBackedUp = false;
    try {
      const rawState = await env.COUPLE_KV.get(STATE_KEY);
      if (rawState) {
        const record = JSON.parse(rawState);
        if (record?.state) {
          await backupStateToDrive(env, record.state);
          stateBackedUp = true;
        }
      }
    } catch (err) {
      console.error("gdrive_initial_state_backup_err", String(err));
    }

    return jsonResponse({ ok: true, configured: true, folderName, stateBackedUp });
  }

  if (request.method === "POST" && action === "sync-state") {
    const cfg = await getBackupConfig(env);
    if (!cfg.configured) {
      return jsonResponse({ error: "Google Drive backup is not configured" }, 400);
    }
    const rawState = await env.COUPLE_KV.get(STATE_KEY);
    if (!rawState) {
      return jsonResponse({ error: "No state data found to back up" }, 400);
    }
    const record = JSON.parse(rawState);
    if (!record?.state) {
      return jsonResponse({ error: "No state data found to back up" }, 400);
    }
    try {
      const res = await backupStateToDrive(env, record.state);
      return jsonResponse({ ok: true, lastStateBackupAt: res.lastStateBackupAt });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : String(err) },
        502
      );
    }
  }

  if (request.method === "POST" && action === "sync-photo") {
    const body = await request.json();
    const id = String(body?.id || "").trim();
    if (!PHOTO_ID_RE.test(id)) {
      return jsonResponse({ error: "Invalid photo ID" }, 400);
    }
    const cfg = await getBackupConfig(env);
    if (!cfg.configured) {
      return jsonResponse({ error: "Google Drive backup is not configured" }, 400);
    }
    const { value, metadata } = await env.COUPLE_KV.getWithMetadata(`${PHOTO_PREFIX}${id}`, {
      type: "arrayBuffer",
    });
    if (!value) {
      return jsonResponse({ error: "Photo not found" }, 404);
    }
    try {
      const res = await backupPhotoToDrive(
        env,
        { id, contentType: metadata?.contentType || "image/jpeg", bytes: value },
        true
      );
      return jsonResponse({
        ok: true,
        id,
        skipped: Boolean(res.skipped),
        fileName: res.fileName || "",
      });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : String(err) },
        502
      );
    }
  }

  return jsonResponse({ error: "Unsupported backup action" }, 400);
}

async function handlePhoto(request, env, url, ctx) {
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
    const copyForBackup = bytes.slice(0);
    const backupPromise = backupPhotoToDrive(env, { id, contentType, bytes: copyForBackup }).catch(
      (err) => console.error("gdrive_photo_backup_err", String(err))
    );
    if (ctx?.waitUntil) {
      ctx.waitUntil(backupPromise);
    } else {
      await backupPromise;
    }
    return jsonResponse({ ok: true, id, url: `/api/photo/${id}`, bytes: bytes.byteLength });
  }

  if (request.method === "DELETE") {
    await env.COUPLE_KV.delete(key);
    return jsonResponse({ ok: true, id });
  }

  return jsonResponse({ error: "Method not allowed" }, 405);
}

async function handleSync(request, env, url, ctx) {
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
    const backupPromise = backupStateToDrive(env, body.state).catch((err) =>
      console.error("gdrive_state_backup_err", String(err))
    );
    if (ctx?.waitUntil) {
      ctx.waitUntil(backupPromise);
    } else {
      await backupPromise;
    }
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
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/photo/")) {
        return await handlePhoto(request, env, url, ctx);
      }
      if (url.pathname === "/api/backup/gdrive") {
        return await handleGdriveBackup(request, env, url);
      }
      if (url.pathname === "/api/sync") {
        return await handleSync(request, env, url, ctx);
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
