// De Blå Mænd — sender web push-adviseringer.
// Klienten kalder med {token, event, ref}. Funktionen tjekker login, finder modtagere og tekst
// på serveren (så ingen kan sende vilkårlige beskeder) og sender via Web Push (VAPID).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const MON = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
const WD = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const fmt = (d: string) => { const x = new Date(d + "T12:00:00"); return `${WD[x.getDay()]} ${x.getDate()}. ${MON[x.getMonth()]}`; };
const first = (n: string) => String(n).split(" ")[0];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { token, event, ref } = await req.json();
    if (!token || !event || ref === undefined) return json({ error: "Mangler data" }, 400);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    const { data: sess } = await sb.from("padel_sessions").select("player_id,last_seen").eq("token", token).maybeSingle();
    if (!sess || Date.now() - new Date(sess.last_seen).getTime() > 4 * 3600e3) return json({ error: "Ikke logget ind" }, 401);
    const { data: me } = await sb.from("padel_players").select("id,name,is_admin,active,can_matches").eq("id", sess.player_id).single();
    if (!me || !me.active) return json({ error: "Ikke logget ind" }, 401);

    const { data: players } = await sb.from("padel_players").select("id,name,sports,guest,active,phone");
    const padel = (players || []).filter((p) => p.active && !p.guest && (p.sports || []).includes("padel"));
    const R = String(ref);
    let recipients: number[] = [], title = "", body = "", url = "#/traening", once = true;

    if (event === "test") {
      once = false; recipients = [me.id]; title = "Adviseringer er slået til"; body = `Hej ${first(me.name)}. Sådan ser en besked fra De Blå Mænd ud.`;
    } else if (event === "training_added") {
      const { data: td } = await sb.from("padel_training_days").select("day,extra,start_time").eq("day", R).maybeSingle();
      if (!td || !td.extra) return json({ error: "Træningen findes ikke" }, 404);
      recipients = padel.filter((p) => p.id !== me.id).map((p) => p.id);
      title = "Ekstra padeltræning";
      url = `#/traening/dag/${R}`;
      body = `${first(me.name)} har oprettet træning ${fmt(R)}${td.start_time ? " kl. " + td.start_time : ""}. Er du med?`;
    } else if (event === "match_created" || event === "lineup_published") {
      if (!(me.is_admin || (event === "match_created" && me.can_matches))) return json({ error: "Ingen adgang" }, 403);
      const { data: m } = await sb.from("padel_matches").select("id,opponent,match_date,match_time,location").eq("id", +R).maybeSingle();
      if (!m) return json({ error: "Kampen findes ikke" }, 404);
      url = `#/kamp/${m.id}`;
      const when = `${fmt(m.match_date)}${m.match_time ? " kl. " + m.match_time : ""}`;
      if (event === "match_created") {
        recipients = padel.filter((p) => p.id !== me.id).map((p) => p.id);
        title = `Ny kamp mod ${m.opponent}`;
        body = `${when}${m.location ? " · " + m.location : ""}. Meld ind, om du kan spille.`;
      } else {
        const { data: lu } = await sb.from("padel_lineups").select("player_id").eq("match_id", m.id);
        recipients = [...new Set((lu || []).map((l) => l.player_id))].filter((id) => id !== me.id);
        title = "Du er på holdet";
        body = `Mod ${m.opponent}, ${when}. Se hvem du spiller med.`;
      }
    } else if (event === "pay_reminder") {
      once = false;
      const { data: bk } = await sb.from("padel_training_bookers").select("player_id,slot").eq("day", R).order("slot");
      const booker = (bk || [])[0];
      if (!booker || !(me.is_admin || (bk || []).some((b) => b.player_id === me.id))) return json({ error: "Kun bookeren" }, 403);
      const { data: td } = await sb.from("padel_training_days").select("price").eq("day", R).maybeSingle();
      const { data: su } = await sb.from("padel_training_signups").select("player_id,status").eq("day", R).eq("status", "ja");
      const { data: paid } = await sb.from("padel_training_payments").select("player_id").eq("day", R).eq("paid", true);
      const n = (su || []).length, price = td?.price ? Number(td.price) : 0;
      if (!price || !n) return json({ error: "Der er ingen pris" }, 400);
      const per = Math.ceil(price / n), paidSet = new Set((paid || []).map((x) => x.player_id));
      const bp = (players || []).find((p) => p.id === booker.player_id);
      recipients = (su || []).map((x) => x.player_id).filter((id) => id !== booker.player_id && !paidSet.has(id));
      title = "Husk at betale for banen";
      body = `${per} kr. til ${bp ? first(bp.name) : "bookeren"}${bp?.phone ? " på MobilePay " + bp.phone : ""} for padel ${fmt(R)}.`;
      const { data: recent } = await sb.from("padel_push_log").select("id").eq("event", event).eq("ref", R).gte("created_at", new Date(Date.now() - 6 * 3600e3).toISOString()).limit(1);
      if (recent && recent.length) return json({ sent: 0, note: "Påmindelsen er allerede sendt inden for 6 timer" });
    } else return json({ error: "Ukendt hændelse" }, 400);

    if (once) {
      const { data: done } = await sb.from("padel_push_log").select("id").eq("event", event).eq("ref", R).limit(1);
      if (done && done.length) return json({ sent: 0, note: "Allerede sendt" });
    }

    const { data: cfg } = await sb.from("padel_push_config").select("key,value");
    const c = Object.fromEntries((cfg || []).map((x) => [x.key, x.value]));
    webpush.setVapidDetails(c.vapid_subject, c.vapid_public, c.vapid_private);

    const { data: subs } = recipients.length
      ? await sb.from("padel_push_subs").select("endpoint,p256dh,auth,player_id").eq("active", true).in("player_id", recipients)
      : { data: [] as { endpoint: string; p256dh: string; auth: string; player_id: number }[] };
    const payload = JSON.stringify({ title, body, url });
    let sent = 0;
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "normal" });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sb.from("padel_push_subs").update({ active: false }).eq("endpoint", s.endpoint);
      }
    }));
    await sb.from("padel_push_log").insert({ event, ref: R, sent_by: me.id, recipients: sent });
    return json({ sent, devices: (subs || []).length });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
