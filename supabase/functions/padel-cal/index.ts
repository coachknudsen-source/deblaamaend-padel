// De Blå Mænd — personligt kalenderabonnement (ICS).
// GET ?k=<kalendernøgle>. Nøglen er en separat, hemmelig nøgle pr. spiller (padel_cal_tokens),
// som kun giver læseadgang til kalenderen og ikke kan bruges til at logge ind. Den kan nulstilles i Profil.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://coachknudsen-source.github.io/deblaamaend-padel/";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const esc = (s: string) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// Fold lange linjer (RFC 5545: max 75 oktetter).
const fold = (line: string) => {
  const out: string[] = []; let cur = "", len = 0;
  for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (len + b > 73) { out.push(cur); cur = " "; len = 1; } cur += ch; len += b; }
  out.push(cur); return out.join("\r\n");
};
const local = (day: string, h: number, m: number) => `${day.replace(/-/g, "")}T${pad(h)}${pad(m)}00`;
const addMin = (day: string, h: number, m: number, mins: number) => {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCMinutes(h * 60 + m + mins);
  return local(iso(d), d.getUTCHours(), d.getUTCMinutes());
};
// "17–19", "17:30-19", "18.00" → [h, m, varighed i min]
const parseTime = (t: string | null, defH: number, defM: number, defDur: number): [number, number, number] => {
  const x = String(t || "").match(/(\d{1,2})(?:[:.](\d{2}))?(?:\s*[–\-]\s*(\d{1,2})(?:[:.](\d{2}))?)?/);
  if (!x) return [defH, defM, defDur];
  const h = +x[1], m = +(x[2] || 0);
  if (h > 23 || m > 59) return [defH, defM, defDur];
  const dur = x[3] ? ((+x[3]) * 60 + +(x[4] || 0)) - (h * 60 + m) : defDur;
  return [h, m, dur > 0 && dur <= 600 ? dur : defDur];
};
const STATUS: Record<string, string> = { ja: "Du er tilmeldt.", nej: "Du har meldt afbud.", maaske: "Du har svaret måske." };

const VTZ = ["BEGIN:VTIMEZONE", "TZID:Europe/Copenhagen",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE"];

Deno.serve(async (req) => {
  const k = new URL(req.url).searchParams.get("k") || "";
  if (!UUID.test(k)) return new Response("Ugyldigt link", { status: 404 });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ct } = await sb.from("padel_cal_tokens").select("player_id").eq("token", k).maybeSingle();
  if (!ct) return new Response("Linket er ikke længere gyldigt. Hent et nyt under Profil.", { status: 404 });
  const { data: me } = await sb.from("padel_players").select("id,name,active,sports").eq("id", ct.player_id).single();
  if (!me || !me.active) return new Response("Ikke aktiv", { status: 404 });
  const sports: string[] = me.sports || ["padel"];
  const padel = sports.includes("padel"), bad = sports.includes("badminton");

  const now = new Date(), from = new Date(now), to = new Date(now);
  from.setUTCDate(from.getUTCDate() - 28); to.setUTCDate(to.getUTCDate() + 84);
  const F = iso(from), T = iso(to);
  const [{ data: tdays }, { data: tsign }, { data: matches }, { data: msign }] = await Promise.all([
    sb.from("padel_training_days").select("day,court_rantz,court_city,extra,start_time").gte("day", F).lte("day", T),
    sb.from("padel_training_signups").select("day,status").eq("player_id", me.id).gte("day", F),
    padel ? sb.from("padel_matches").select("id,match_date,match_time,opponent,location,address,home,deleted").gte("match_date", F).lte("match_date", T) : Promise.resolve({ data: [] }),
    sb.from("padel_signups").select("match_id,status").eq("player_id", me.id),
  ]);
  const td = new Map((tdays || []).map((d) => [d.day, d]));
  const ts = new Map((tsign || []).map((s) => [s.day, s.status]));
  const ms = new Map((msign || []).map((s) => [s.match_id, s.status]));
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const ev: string[][] = [];
  const add = (uid: string, start: string, end: string, summary: string, loc: string, desc: string, url: string) =>
    ev.push(["BEGIN:VEVENT", `UID:${uid}@deblaamaend`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Europe/Copenhagen:${start}`, `DTEND;TZID=Europe/Copenhagen:${end}`,
      `SUMMARY:${esc(summary)}`, ...(loc ? [`LOCATION:${esc(loc)}`] : []), `DESCRIPTION:${esc(desc)}`, `URL:${url}`, "END:VEVENT"]);

  // Faste træninger (onsdag padel, mandag badminton) + ekstra padeltræninger.
  for (const d = new Date(`${F}T00:00:00Z`); iso(d) <= T; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = iso(d), wd = d.getUTCDay(), row = td.get(day);
    const isPadel = padel && (wd === 3 || (row && row.extra && wd !== 1 && wd !== 3));
    const isBad = bad && wd === 1;
    if (!isPadel && !isBad) continue;
    const base = isBad ? "#/badminton" : "#/traening", link = `${SITE}${base}/dag/${day}`;
    const past = day < iso(now), status = STATUS[ts.get(day) || ""] || (past ? "" : "Du har ikke svaret endnu.");
    let start: [number, number, number], summary: string, loc = "";
    if (isBad) { start = [20, 0, 60]; summary = "Badminton · Mandags Fjer"; loc = row && row.court_rantz ? "Skårup" : ""; }
    else if (wd === 3 && !(row && row.extra)) {
      start = [18, 0, 120]; summary = "Padeltræning · De Blå Mænd";
      loc = [row?.court_rantz ? "Rantz" : "", row?.court_city ? "City" : ""].filter(Boolean).join(" og ");
    } else {
      start = parseTime(row!.start_time, 18, 0, 120); summary = "Ekstra padeltræning · De Blå Mænd";
      loc = [row?.court_rantz ? "Rantz" : "", row?.court_city ? "City" : ""].filter(Boolean).join(" og ");
    }
    const [h, m, dur] = start;
    add(`t-${day}-${me.id}`, local(day, h, m), addMin(day, h, m, dur), summary, loc,
      past ? `${status ? status + "\n" : ""}Se træningen: ${link}` : `${status}\nTilmeld eller meld afbud: ${link}`, link);
  }
  // Holdkampe.
  for (const m of matches || []) {
    if (m.deleted) continue;
    const [h, mi] = parseTime(m.match_time, 19, 0, 180);
    const link = `${SITE}#/kamp/${m.id}`;
    const status = STATUS[ms.get(m.id) || ""] || "Du har ikke svaret endnu.";
    add(`m-${m.id}-${me.id}`, local(m.match_date, h, mi), addMin(m.match_date, h, mi, 180),
      `${m.home ? "Hjemmekamp" : "Udekamp"} mod ${m.opponent}`, [m.location, m.address].filter(Boolean).join(", "),
      `${status}\nSvar på om du kan spille: ${link}`, link);
  }

  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//De Blaa Maend//Padel//DA", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${padel ? "De Blå Mænd" : "Mandags Fjer"}`, "X-WR-TIMEZONE:Europe/Copenhagen",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...VTZ, ...ev.flat(), "END:VCALENDAR"];
  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-cache", "Content-Disposition": 'inline; filename="deblaamaend.ics"' },
  });
});
