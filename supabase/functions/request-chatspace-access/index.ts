import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGIN = "https://yenulab.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  if (req.headers.get("origin") !== ALLOWED_ORIGIN) return json(403, { error: "Origin not allowed." });

  let input: { username?: string; display_name?: string; password?: string };
  try { input = await req.json(); } catch { return json(400, { error: "Invalid request." }); }
  const username = String(input.username || "").trim().toLowerCase();
  const displayName = String(input.display_name || "").trim();
  const password = String(input.password || "");

  if (!/^[a-z0-9_]{3,20}$/.test(username)) return json(400, { error: "Username must be 3–20 characters using lowercase letters, numbers or underscores." });
  if (displayName.length < 2 || displayName.length > 40) return json(400, { error: "Display name must be 2–40 characters." });
  if (password.length < 12 || password.length > 128) return json(400, { error: "Choose a password with at least 12 characters." });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(500, { error: "ChatSpace signup is temporarily unavailable." });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + ":" + url));
  const clientHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  const { data: allowed, error: rateError } = await admin.rpc("check_chatspace_signup_rate_limit", { p_client_hash: clientHash });
  if (rateError) return json(503, { error: "Could not safely check signup limits. Please try again later." });
  if (allowed !== true) return json(429, { error: "Too many signup attempts from this network. Try again in an hour." });

  const { data: existing, error: lookupError } = await admin.from("profiles")
    .select("id").eq("username", username).maybeSingle();
  if (lookupError) return json(500, { error: "Could not check that username. Please try again." });
  if (existing) return json(409, { error: "That username is already taken." });

  const email = username + "@users.chatspace.invalid";
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: displayName },
  });
  if (createError || !created.user) {
    const message = createError?.message || "";
    return json(409, { error: message.toLowerCase().includes("already") ? "That username is already taken." : "Could not create the account. Check the details and try again." });
  }

  const { error: profileError } = await admin.from("profiles").update({
    username, display_name: displayName, email: null, approval_status: "approved", must_change_password: false,
  }).eq("id", created.user.id);
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json(500, { error: "Could not finish setting up the account. Please try again." });
  }

  return json(200, { success: true, message: "Account created. You can now log in with your username and password." });
});