// Supabase Edge Function: objednávky z webu ve formátu importu PREMIER (e-shop, „Vstupní údaje – Objednávky“).
//
// Struktura CSV (oddělovač ;), jeden údaj na řádek:
//   tabulka;číslo objednávky;název údaje tabulky;hodnota;[číslo položky];[číslo rozčlenění]
//   OB_IN    = hlavička objednávky, POL_OBIN = položky, POL_SDT = rozčlenění (nepovinné, ?sdt=1)
// Datum DD.MM.RRRR, text UTF-8 (jen znaky Windows-1250), logické hodnoty .T./.F., desetinná tečka.
// Ověřeno skriptem proti popisu polí Objed.xlsx (názvy polí, délky C(n), čísla N(p,s), datum).
//
// Kdo smí stahovat:
//   a) PREMIER (automaticky z www adresy): …/premier-objednavky?klic=<PREMIER_TOKEN>
//      → vrátí objednávky, které si ještě nestáhl, a označí je (premier_exported_at).
//         ?nahled=1 = jen ukázat, neoznačovat.
//   b) Správce ze stránky spravce.html (přihlášený): ?vse=1 = i už předané, ?oznacit=1 = označit jako předané.
//
// Klíč: vygenerovat ve Správě → PREMIER (uloží se do premier_settings), případně Secrets: PREMIER_TOKEN.
// SUPABASE_URL a klíče doplní Supabase sám. U funkce vypnout „Verify JWT with legacy secret“.

import { createClient } from "npm:@supabase/supabase-js@2.117.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "content-disposition, x-pocet-objednavek",
};

const firstKey = (v?: string) => {
  if (!v) return "";
  try {
    const j = JSON.parse(v);
    if (Array.isArray(j)) return String(j[0] ?? "");
    if (j && typeof j === "object") return String((j as Record<string, string>).default ?? Object.values(j)[0] ?? "");
  } catch { /* obyčejný řetězec */ }
  return v;
};

// Znaky, které umí čeština Windows-1250 (v ní PREMIER pracuje). Cokoli jiného (emoji, azbuka…) se zjednoduší
// (písmeno bez diakritiky), jinak vynechá — aby import nespadl ani na neobvyklé poznámce klienta.
const CP1250 = new Set([..." !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~€‚„…†‡‰Š‹ŚŤŽŹ‘’“”•–—™š›śťžźˇ˘Ł¤Ą¦§¨©Ş«¬®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙"]);
const fit1250 = (s: string) => [...s.normalize("NFC")].map((ch) => {
  if (CP1250.has(ch)) return ch;
  const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return [...base].every((b) => CP1250.has(b)) ? base : "";
}).join("");

// Hodnota do CSV: středník → čárka, uvozovky " → ' (import oddělený ; je bere jako hranici textu),
// bez zalomení řádků a tvrdých mezer, jen znaky Windows-1250, oříznutá na délku pole z popisu PREMIERu.
const txt = (v: unknown, max: number) =>
  fit1250(String(v ?? "")
    .replace(/\s*;\s*/g, ", ").replace(/"/g, "'")
    .replace(/\s+/g, " "))   // \s = i zalomení, tabulátor, tvrdá mezera, oddělovače řádků, BOM
    .replace(/ {2,}/g, " ").trim().slice(0, max).trim();
const num = (v: unknown, dec = 2) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(dec) : "";
};
const prague = (iso: string) => {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat("cs-CZ", {
    timeZone: "Europe/Prague", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { date: `${g("day")}.${g("month")}.${g("year")}`, time: `${g("hour")}:${g("minute")}:${g("second")}` };
};

// Jednoduché porovnání tokenu bez úniku délky shody.
const safeEqual = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || firstKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"));
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || firstKey(Deno.env.get("SUPABASE_SECRET_KEYS"));
  const token = Deno.env.get("PREMIER_TOKEN") ?? "";
  const plain = (msg: string, status: number) =>
    new Response(msg, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
  if (!anon || !service) return plain("Funkce nemá přístupové klíče projektu.", 500);

  const db = createClient(supaUrl, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // --- kdo volá ---
  let mode: "premier" | "admin" | null = null;
  const klic = url.searchParams.get("klic") ?? "";
  // Klíč: z Secrets (PREMIER_TOKEN), nebo vygenerovaný ve Správě → PREMIER (tabulka premier_settings).
  let dbToken = "", allowedIps: string[] = [];
  if (klic) {
    const { data: st } = await db.from("premier_settings").select("token, allowed_ips").eq("id", 1).maybeSingle();
    dbToken = st?.token ?? "";
    allowedIps = String(st?.allowed_ips ?? "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  }
  // IP adresa volajícího (za proxy Supabase): první z x-forwarded-for, případně cf-connecting-ip / x-real-ip.
  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0] || "").trim();
  const isAdminCaller = async () => {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth) return false;
    const asUser = createClient(supaUrl, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return false;
    const { data: a } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
    return !!a;
  };
  if (klic && (safeEqual(klic, token) || safeEqual(klic, dbToken))) {
    // Klíč sedí — je-li nastaven seznam povolených IP, musí volající být na něm (uniklá adresa jinde nefunguje).
    // Výjimka: náhled bez označení (nahled=1) z odjinud smí jen přihlášený správce (tlačítko ve Správě).
    const adminPreview = url.searchParams.get("nahled") === "1" && allowedIps.length && !allowedIps.includes(ip) && await isAdminCaller();
    if (allowedIps.length && !allowedIps.includes(ip) && !adminPreview) {
      await db.from("premier_settings").update({ last_denied_at: new Date().toISOString(), last_denied_ip: ip.slice(0, 64) }).eq("id", 1);
      return plain("Přístup odepřen (IP adresa není povolena).", 403);
    }
    mode = "premier";
  } else if (await isAdminCaller()) {
    mode = "admin";
  }
  if (!mode) return plain("Přístup odepřen.", 401);

  const all = mode === "admin" && url.searchParams.get("vse") === "1";
  const mark = mode === "premier" ? url.searchParams.get("nahled") !== "1" : url.searchParams.get("oznacit") === "1";
  const withSdt = url.searchParams.get("sdt") === "1";

  // --- objednávky ---
  let q = db.from("orders")
    .select("id, number, status, note, created_at, client_id, clients(company, contact_name, ico, phone), order_items(id, code, base_code, model, variant, color, mount, dimension_text, total_len_cm, quantity, unit_price_czk, line_total_czk, data)")
    .neq("status", "zrusena")
    .order("created_at", { ascending: true })
    .limit(500);
  if (!all) q = q.is("premier_exported_at", null);
  const { data: orders, error } = await q;
  if (error) return plain("Objednávky se nepodařilo načíst: " + error.message, 500);

  // Mapa našich kódů na skladové karty PREMIERu (nepovinná).
  const { data: codes } = await db.from("premier_codes").select("code, scislo, mj");
  const codeMap = new Map((codes ?? []).map((c) => [c.code, c]));

  // E-maily klientů (jsou v auth.users).
  const emails = new Map<string, string>();
  for (const id of new Set((orders ?? []).map((o) => o.client_id))) {
    const { data } = await db.auth.admin.getUserById(id);
    if (data?.user?.email) emails.set(id, data.user.email);
  }

  const rows: string[] = [];
  const add = (...cols: (string | number)[]) => rows.push(cols.map(String).join(";"));

  for (const o of orders ?? []) {
    const n = o.number;
    const c = (o as any).clients ?? {};
    const { date, time } = prague(o.created_at);
    const head: [string, string][] = [
      ["OBJEDNAVKA", txt(`WEB-${n}`, 24)],
      ["DATUM_VYS", date],
      ["CAS", time],
      ["NAZEV_ODB", txt(c.company, 64)],
      ["ICO_ODB", txt(c.ico, 14)],
      ["PRIJ_ODB", txt(c.contact_name, 48)],
      ["TEL_ODB", txt(c.phone, 20)],
      ["EMAIL_ODB", txt(emails.get(o.client_id), 64)],
      ["POPIS", txt(`Objednávka z webu č. ${n}`, 48)],
      ["POZNAMKA", txt(o.note, 240)],
      // MENA se neposílá: tuzemská objednávka v Kč (s MENA by PREMIER mohl chtít kurz).
    ];
    for (const [k, v] of head) if (v !== "") add("OB_IN", n, k, v);

    const items = ((o as any).order_items ?? []).sort((a: any, b: any) => a.id - b.id);
    items.forEach((it: any, idx: number) => {
      const p = idx + 1;
      const note = txt(it.data?.note, 120);
      const map = codeMap.get(it.base_code);
      const text = [it.variant ? `${it.model} ${it.variant}` : it.model, it.color, it.mount, it.dimension_text]
        .filter(Boolean).join(" · ") + (note ? ` · ${note}` : "");
      const pol: [string, string][] = [
        ["TEXT", txt(text, 192)],
        ["TEXT_2", txt(it.code, 40)],
        ["SCISLO", txt(map?.scislo, 20)],
        ["MNOZSTVI", num(it.quantity, 3)],
        ["MJ", txt(map?.mj || "ks", 6)],
        ["CENA_MJ", it.unit_price_czk == null ? "" : num(it.unit_price_czk, 5)],
        ["CENA", it.line_total_czk == null ? "" : num(it.line_total_czk, 2)],
        ["DALSI_N1", num((it.total_len_cm ?? 0) / 100, 3)],   // délka kolejnice v metrech
        ["DALSI_C1", txt(note, 24)],
        ["DALSI_C2", txt(it.base_code, 24)],
        ["PORDER", String(p)],
      ];
      for (const [k, v] of pol) if (v !== "") add("POL_OBIN", n, k, v, p);

      if (withSdt) {
        const sdt: [string, string][] = [
          ["Y_COL", txt(it.color, 48)],
          ["Y_LAR", txt(it.dimension_text, 48)],
          ["Y_POZNAM", txt(note, 64)],
          ["y_mnozstvi", num(it.quantity, 3)],
          ["Y_SCISLO", txt(map?.scislo, 20)],
        ];
        for (const [k, v] of sdt) if (v !== "") add("POL_SDT", n, k, v, p, 1);
      }
    });
  }

  if (mark && orders?.length) {
    await db.from("orders").update({ premier_exported_at: new Date().toISOString() })
      .in("id", orders.map((o) => o.id)).is("premier_exported_at", null);
  }
  // Záznam, kdy si PREMIER naposledy stahoval (pro přehled ve Správě → PREMIER).
  if (mode === "premier" && url.searchParams.get("nahled") !== "1") {
    await db.from("premier_settings")
      .update({ last_fetch_at: new Date().toISOString(), last_fetch_count: orders?.length ?? 0, last_fetch_ip: ip.slice(0, 64) }).eq("id", 1);
  }

  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return new Response(rows.length ? rows.join("\r\n") + "\r\n" : "", {
    status: 200,
    headers: {
      ...CORS,
      "X-Content-Type-Options": "nosniff",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="objednavky-premier-${stamp}.csv"`,
      "Cache-Control": "no-store",
      "X-Pocet-Objednavek": String(orders?.length ?? 0),
    },
  });
});
