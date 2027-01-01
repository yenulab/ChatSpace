import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return json({ error: "Authentication required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const vapidJson = Deno.env.get("VAPID_KEYS_JSON");
    if (!supabaseUrl || !serviceKey || !vapidJson) {
      return json({ error: "Push service is not configured yet" }, 503);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Invalid session" }, 401);
    const senderId = authData.user.id;
    const { data: senderProfile, error: senderProfileError } = await admin
      .from('profiles').select('display_name,approval_status').eq('id', senderId).maybeSingle();
    if (senderProfileError) throw senderProfileError;
    if (!senderProfile || senderProfile.approval_status !== 'approved') return json({ error: 'Account is not approved' }, 403);

    const body = await req.json();
    const kind = body?.kind;
    const messageId = body?.messageId;
    if (!["dm", "group"].includes(kind) || typeof messageId !== "string") {
      return json({ error: "Invalid message reference" }, 400);
    }

    let message: any;
    let recipientIds: string[] = [];
    let title = "New ChatSpace message";

    if (kind === "dm") {
      const { data, error } = await admin
        .from("direct_messages")
        .select("id,conversation_id,sender_id")
        .eq("id", messageId)
        .maybeSingle();
      if (error) throw error;
      message = data;
      if (!message || message.sender_id !== senderId) return json({ error: "Message not found" }, 404);

      const { data: members, error: membersError } = await admin
        .from("direct_conversation_members")
        .select("user_id")
        .eq("conversation_id", message.conversation_id)
        .neq("user_id", senderId);
      if (membersError) throw membersError;
      recipientIds = (members || []).map((row: any) => row.user_id);
      title = senderProfile.display_name ? `New message from ${senderProfile.display_name}` : "New private message";
    } else {
      const { data, error } = await admin
        .from("group_messages")
        .select("id,group_id,sender_id")
        .eq("id", messageId)
        .maybeSingle();
      if (error) throw error;
      message = data;
      if (!message || message.sender_id !== senderId) return json({ error: "Message not found" }, 404);

      const { data: members, error: membersError } = await admin
        .from("group_members")
        .select("user_id")
        .eq("group_id", message.group_id)
        .neq("user_id", senderId);
      if (membersError) throw membersError;
      recipientIds = (members || []).map((row: any) => row.user_id);
      const { data: group } = await admin.from("chat_groups").select("name").eq("id", message.group_id).maybeSingle();
      title = group?.name ? `New message in ${group.name}` : "New group message";
    }

    recipientIds = [...new Set(recipientIds)].filter((id) => id !== senderId);
    if (!recipientIds.length) return json({ sent: 0, reason: "No recipients" });

    const { data: subscriptions, error: subscriptionsError } = await admin
      .from("chat_push_subscriptions")
      .select("id,user_id,endpoint,subscription")
      .in("user_id", recipientIds);
    if (subscriptionsError) throw subscriptionsError;
    if (!subscriptions?.length) return json({ sent: 0, reason: "No subscribed devices" });

    const exportedKeys = JSON.parse(vapidJson);
    const vapidKeys = await webpush.importVapidKeys(exportedKeys);
    const appServer = await webpush.ApplicationServer.new({
      contactInformation: "mailto:adminadmin@chatspace.cloud-url.net",
      vapidKeys,
    });

    const payload = JSON.stringify({
      title,
      body: "Open ChatSpace to read your new message.",
      url: "./",
      tag: `chatspace-${kind}-${messageId}`,
    });

    let sent = 0;
    const expiredIds: string[] = [];
    await Promise.all((subscriptions || []).map(async (row: any) => {
      try {
        await appServer.subscribe(row.subscription).pushTextMessage(payload, { ttl: 60 });
        sent++;
      } catch (error) {
        if (error instanceof webpush.PushMessageError && error.isGone()) expiredIds.push(row.id);
        else console.error("Push delivery failed:", error);
      }
    }));

    if (expiredIds.length) {
      await admin.from("chat_push_subscriptions").delete().in("id", expiredIds);
    }
    return json({ sent, expiredRemoved: expiredIds.length });
  } catch (error) {
    console.error("send-chat-push error:", error);
    return json({ error: "Could not send push notifications" }, 500);
  }
});
