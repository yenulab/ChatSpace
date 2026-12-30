# ChatSpace TURN setup

This change adds Metered Open Relay TURN to the existing WebRTC peer-connection setup. Supabase Realtime signalling, call screens, and the existing STUN fallback remain in place.

## Supabase Edge Function

The function `chatspace-turn-manager` is deployed to the existing ChatSpace project with JWT verification enabled. It authenticates the caller, verifies an approved ChatSpace profile, and only allows the owner role to inspect administrative status or usage.

## Configure provider secrets

In the Supabase Dashboard for project `uxdzybqammumjeziyjpx`, open **Edge Function Secrets** and add:

- `METERED_APP_NAME`: the app-name portion of your Metered domain (for example, the part before `.metered.live`).
- `METERED_SECRET_KEY`: the Metered account secret key.

Do not put either value in this repository, browser code, issue comments, or ChatGPT messages. Supabase documents that Edge Function secrets are managed in the Dashboard or with the Supabase CLI and are made available to deployed functions as environment variables: https://supabase.com/docs/guides/functions/secrets

## Runtime behavior

- Approved ChatSpace members request temporary TURN ICE server configuration through the authenticated Edge Function.
- Credentials expire after four hours. The browser caches them in memory and requests a fresh set before expiry.
- Metered says newly created credentials may take up to two minutes to propagate, so ChatSpace prefetches credentials after sign-in.
- The provider account secret and per-credential API key are never returned to the browser. Only the temporary ICE server configuration (including temporary TURN username/password) is returned, as required by WebRTC.
- If TURN is unavailable or not configured, ChatSpace retains its previous Google STUN fallback. Calls may still work on direct-connect networks, but relay connectivity is not established by that fallback.
- Metered usage is available to the ChatSpace owner through the Edge Function's `usage` action when the provider plan supports it.

## Verification still required

After adding the two secrets, sign in to ChatSpace and test calls between two separate devices/networks. Confirm relay candidates in browser WebRTC diagnostics and verify the ICE candidate pair is selected. A deployed function alone does not prove end-to-end calling works.

Metered's credential creation and propagation guidance: https://www.metered.ca/docs/turnserver-guides/expiring-turn-credentials/
