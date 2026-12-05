# HAUA GROUP Website

Repository for the HAUA GROUP multilingual corporate website.

## Architecture
- `public/`: the only directory published by Cloudflare Pages.
- `functions/`: Cloudflare Pages Functions; kept at the repository root and executed as server-side routes.
- `scripts/`: local validation scripts; never published as static assets.
- `wrangler.toml`: Cloudflare Pages configuration.

## Local checks
- Node.js is required.
- Run `npm run check` before opening a pull request.

## Deployment
Cloudflare Pages publishes only `public/`. The GitHub Actions workflow deploys that directory. Functions remain in the repository-level `functions/` directory.

## Languages
The public website supports English, Bengali and Arabic.
