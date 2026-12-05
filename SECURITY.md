# Security policy — HAUA GROUP

## Access model
- Public visitors can read active company profiles, active categories, published products, and published site content.
- Public visitors can submit inquiries and guest COD orders only through validated server endpoints. Guest order writes use the Supabase server-side secret key; it is never sent to browsers.
- Administrators sign in through the private /admin/ portal. There is no public registration.
- Every privileged request revalidates the Supabase Auth user and reads the administrator profile from the database. User-editable metadata is never used for authorization.
- Company administrators are scoped to their assigned company. Group administrators have group-wide scope. Supabase RLS remains the final authorization boundary.

## Secrets and sessions
- The browser uses only the Supabase project URL and publishable key.
- Server-side Cloudflare Pages Functions use the Supabase secret key for privileged guest-order operations. It must exist only as the `SUPABASE_SECRET_KEY` Pages secret and must never be sent to browsers, committed, or printed in logs.
- Admin access and refresh tokens are stored in a Secure, HttpOnly, SameSite=Strict, host-only cookie named `__Host-haua_session`.
- The session cookie lifetime is limited to 7 days; expired access tokens are refreshed server-side when possible.
- Mutating browser requests require a same-origin Origin header.
- API responses are marked private/no-store.

## Cloudflare Pages environment variables
Required server-side settings:
- `SUPABASE_URL` — project URL (not secret)
- `SUPABASE_PUBLISHABLE_KEY` — publishable browser/server key (not secret)
- `SUPABASE_SECRET_KEY` — secret key; configure as an encrypted Pages secret, never as a plain-text public variable

For local Pages Functions development, copy `.dev.vars.example` to `.dev.vars` and insert local credentials. Never commit `.dev.vars`.

Never add secret keys, database passwords, access tokens, or user credentials to GitHub, client-side code, or build logs.

## Before production launch
- Provision administrators through a trusted private process. Customer sign-up must never grant administrator roles.
- Verify Supabase Auth email/password policy, MFA availability, password strength, and rate limits. Leaked Password Protection is an optional owner-controlled setting and may be enabled when the project plan supports it.
- Run Supabase Security Advisor and test anonymous, company-admin, and group-admin access separately.
- Add abuse controls to public write endpoints; optional Cloudflare Bot Fight Mode / Turnstile can be configured later if needed.
- Review CSP and all response headers against the final deployed host.
- Perform dependency, endpoint, RLS, and mobile/desktop functional testing.
