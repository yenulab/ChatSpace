# ChatSpace

A private friends-and-groups messaging app built with Supabase.

## Files to upload

Extract the ChatSpace-Supabase-Updated.zip package and upload these files to the repository root:

- `index.html`
- `manifest.webmanifest`
- `icon.svg`
- `sw.js`

Keep the filenames exactly as shown.

## Publish with GitHub Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Commit the four application files to the `main` branch.
4. The workflow in `.github/workflows/pages.yml` will publish the site.
5. Find the public address under **Settings → Pages**.

## Supabase setup

The app is configured for the separate ChatSpace Supabase project. Its browser publishable key is included in `index.html`; this key is designed for frontend use. Never add a Supabase secret or service-role key to this repository.

In Supabase **Authentication → URL Configuration**:
- Set **Site URL** to the GitHub Pages URL.
- Add the GitHub Pages URL and its `/**` wildcard to the Redirect URLs.

Keep email confirmation enabled. Friends create accounts, verify their email, then join using the current four-digit group code.

## Privacy

The GitHub repository contains public frontend source code. Chat messages, profiles and group memberships are stored in Supabase and protected by database Row Level Security. The app is not end-to-end encrypted; do not send sensitive information.

Free-plan usage limits and service availability apply.
