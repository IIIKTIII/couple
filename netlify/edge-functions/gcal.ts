import type { Config, Context } from "@netlify/edge-functions";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function unfoldIcs(raw: string): string[] {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDate(raw: string): { date: string; time: string; allDay: boolean } | null {
  const clean = raw.trim();
  // Format: YYYYMMDD (all-day)
  const mDate = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (mDate) {
    return { date: `${mDate[1]}-${mDate[2]}-${mDate[3]}`, time: "", allDay: true };
  }
  // Format: YYYYMMDDTHHMMSS(Z?)
  const mDateTime = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (mDateTime) {
    const [, y, mo, d, h, mi, s, isUtc] = mDateTime;
    if (isUtc === "Z") {
      // Convert UTC to Asia/Taipei (UTC+8)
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

function parseIcsEvents(icsText: string, sourceLabel: string) {
  const lines = unfoldIcs(icsText);
  const events: Array<{
    id: string;
    title: string;
    date: string;
    time: string;
    location: string;
    note: string;
    source: string;
    isGoogle: boolean;
  }> = [];

  let inEvent = false;
  let cur: Record<string, string> = {};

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
    const rawKey = line.slice(0, colonIdx).toUpperCase();
    const key = rawKey.split(";")[0];
    const value = line.slice(colonIdx + 1);
    if (!cur[key]) {
      cur[key] = value;
    }
  }

  return events;
}

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "請使用 POST 請求" }, 405);
  }

  try {
    const body = (await req.json()) as { url?: string; label?: string };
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
  } catch (err) {
    console.error("gcal sync error:", err);
    return jsonResponse(
      { error: "同步 Google 日曆時發生錯誤", detail: err instanceof Error ? err.message : String(err) },
      500
    );
  }
};

export const config: Config = {
  path: "/api/gcal",
};
