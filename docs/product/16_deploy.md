# 16 · Deploying to Cloudflare Pages

Draft v0.2, 2026-12-07 (sprint track T7). Tags: [EVIDENCE: path or command] · [HYPOTHESIS] · [GAP] · [UNVERIFIED]. **Deployed with wrangler from the command line** (§0); §1–§7 describe the dashboard Git integration, which is not connected yet. Dashboard labels are from Cloudflare's documentation as remembered [UNVERIFIED].

CI keeps exactly three jobs: lint, typecheck, test [EVIDENCE: .github/workflows]. A per-PR preview-deploy workflow that needs a Cloudflare API token is proposed in its own PR from `phase-t7x-preview-workflow`, left for the owner to review (§10).

## 0. Live deploys (wrangler, 2026-12-07)

| | URL | Cloudflare project |
|---|---|---|
| App | https://molbhav-app.pages.dev | Pages `molbhav-app` (production branch `main`) |
| Showcase site | https://molbhav-es8.pages.dev | Pages `molbhav` (the `molbhav` subdomain was taken, so Pages added `-es8`) |
| API Worker | https://molbhav-worker.molbhav.workers.dev | Worker `molbhav-worker` (account workers.dev subdomain `molbhav`, set by the owner) |

Each folder has a `wrangler.toml` with `name` and `pages_build_output_dir = "./dist"` and nothing else: no bindings, no secrets [EVIDENCE: apps/app/wrangler.toml, apps/site/wrangler.toml]. No account id is committed: wrangler reads it from the login.

**Exact commands** (run from the repository root, logged in with `npx wrangler login`; wrangler 4.171.1):

```bash
# once: create the projects. wrangler 4.171 now redirects Pages commands to Workers static
# assets and fails without --force; --force creates a classic Pages project. Only needed once.
(cd apps/app  && npx wrangler pages project create molbhav-app --production-branch main --force)
(cd apps/site && npx wrangler pages project create molbhav     --production-branch main --force)

# every deploy: build, then upload dist/ (with dist/_headers) as a production deploy
npm ci
npm run build -w apps/app && npm run build -w apps/site
H=$(git rev-parse HEAD)
(cd apps/app  && npx wrangler pages deploy --branch main --commit-hash $H)
(cd apps/site && npx wrangler pages deploy --branch main --commit-hash $H)

# then the smoke test (§9)
node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev
```

wrangler must run from inside `apps/app` or `apps/site`: from the workspace root it refuses ("application detection logic has been run in the root of a workspace"). A deploy with `--branch` other than `main` is a preview at `<branch>.<project>.pages.dev`.

**Deploy log**

| When (UTC) | What | Commit | Deployment | Smoke |
|---|---|---|---|---|
| 2026-12-07 17:43 | app, first deploy | `bac1770` (main) | https://0309e9da.molbhav-app.pages.dev | pass (below) |
| 2026-12-07 17:43 | site, first deploy | `bac1770` (main) | https://ef9ba3f5.molbhav-es8.pages.dev | pass (below) |
| 2026-12-08 | Worker skeleton, first deploy (`cd apps/worker && npx wrangler deploy`) | `dc17e41` (main) | version `ec4663d8` | 5 pass, 2 expected fails (below) |
| 2026-12-09 | app, site and Worker, the demo (tag `demo-final`) | `6b59550` (main) | https://52732d7b.molbhav-app.pages.dev · https://2c050c44.molbhav-es8.pages.dev · Worker version `6ef632e2` | 7/7 pass |

The new `*.pages.dev` subdomain answered 522 and a TLS handshake error for about five minutes after the first deploy, then 200: wait before the first smoke run.

## 1. Two projects, one repository

| | App | Showcase site |
|---|---|---|
| What | `apps/app`: Vite + React PWA | `apps/site`: static Astro page |
| Project name (suggestion) | `molbhav-app` | `molbhav` |
| Framework preset | None | None (the build command below already runs Astro) |
| Root directory | *(leave empty: the repository root)* | *(leave empty: the repository root)* |
| Build command | `npm run build -w apps/app` | `npm run build -w apps/site` |
| Build output directory | `apps/app/dist` | `apps/site/dist` |
| Node version | from `.nvmrc` (24.13.1); see §3 | same |
| Headers | `apps/app/public/_headers` → copied to `dist/_headers` | `apps/site/public/_headers` → `dist/_headers` |
| Not-found paths | serve the app (SPA fallback, §4) | serve the home page (same default, §4) |
| Environment variables | none except `NODE_VERSION` if needed (§3) | same |

**Why the root directory stays empty.** This is an npm-workspaces monorepo: there is one `package-lock.json`, at the root, and the app and site import `packages/engine`, `packages/analyser` and `packages/tokens` from the workspace [EVIDENCE: package.json "workspaces"]. If the root directory were `apps/app`, Cloudflare would install from `apps/app` alone, without the lockfile or the workspace packages, and the build would fail or install unpinned versions [HYPOTHESIS: not tried]. With the root left empty, Cloudflare runs `npm ci` at the root (it sees `package-lock.json`) and the `-w` build command builds one workspace [UNVERIFIED: that Pages runs `npm ci` rather than `npm install` when a lockfile is present].

**Build watch paths** (optional, Settings → Builds): to stop a site change from rebuilding the app, set include paths per project, e.g. app: `apps/app/*`, `packages/*`, `package-lock.json`; site: `apps/site/*`, `packages/*`, `package-lock.json` [UNVERIFIED: the setting's exact syntax].

## 2. Step by step (dashboard), for each project

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Authorise the Cloudflare Pages GitHub app **for this one repository only** (not "All repositories").
3. Pick the repository → **Begin setup**.
4. **Project name**: as in §1. **Production branch**: `main`.
5. **Build settings**: Framework preset *None*; build command and output directory exactly as in §1; **Root directory (advanced)**: leave empty.
6. **Environment variables**: add none, unless the build log shows a Node version other than 24.13.1 (then §3).
7. **Save and Deploy**. Wait for the first build; open the `*.pages.dev` URL it gives.
8. Check the headers arrived (§5) before telling anyone the URL.
9. Repeat for the second project.

## 3. Node version

The repository pins Node 24.13.1 in `.nvmrc` at the root [EVIDENCE: .nvmrc]; npm 11 comes with it. Cloudflare's current build image reads `.nvmrc` / `.node-version` from the root directory [UNVERIFIED]. Confirm in the first build log ("Installing nodejs 24.13.1" or similar). If it shows another version, add the environment variable `NODE_VERSION` = `24.13.1` for both Production and Preview, then **Retry deployment**. This value is not a secret.

## 4. Headers, CSP and the not-found fallback

Each project's `public/_headers` is the only source of the response headers [EVIDENCE: apps/app/public/_headers; apps/site/public/_headers]:

- **Content-Security-Policy**: `default-src 'self'`, `connect-src 'self'`, `script-src 'self'`, `style-src 'self'`, `img-src 'self' data:`, `font-src 'self'`, `worker-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'` (the app adds `manifest-src 'self'`). **No `'unsafe-inline'` and no `'unsafe-eval'` in either project.**
  - The app needs nothing else: its HTML has no inline script or style, the analyser Worker and the service worker are same-origin files [EVIDENCE: apps/app/dist/index.html after `npm run build -w apps/app`].
  - The site needs three **hashes**: Astro writes its island loader script, its media-directive script and a one-line `astro-island { display: contents }` style into the page. They are allowed by their sha256, not by `'unsafe-inline'`. The poster SVG used two `style="mix-blend-mode:plus-lighter"` attributes; they are now a class (`.poster .blend-light` in `site.css`), so no style attribute needs allowing [EVIDENCE: apps/site/src/lib/poster.ts].
  - After an Astro upgrade the hashes can change. The site's CSP test then fails. Recompute from a fresh build and paste the new values into `apps/site/public/_headers`:
    ```bash
    npm run build -w apps/site && node -e "const s=require('fs').readFileSync('apps/site/dist/index.html','utf8'),c=require('crypto'),h=x=>\"'sha256-\"+c.createHash('sha256').update(x).digest('base64')+\"'\";for(const m of s.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g))console.log(m[1],h(m[2]))"
    ```
- **X-Content-Type-Options** `nosniff`, **Referrer-Policy** `no-referrer`, **Permissions-Policy** `camera=(), microphone=(), geolocation=()`.
- **Caching**: hashed build output (`/assets/*` in the app, `/_astro/*` in the site) is `public, max-age=31536000, immutable`; the HTML (`/`, `/index.html`) and, in the app, `sw.js`, `registerSW.js` and `manifest.webmanifest` are `no-cache`. The rules do not overlap, because Pages joins repeated header names from several matching rules into one value [UNVERIFIED]. Other files get Cloudflare's default caching.
- **Not-found fallback**: neither build has a `404.html`, so Pages serves `index.html` for unknown paths (its single-page-app default) [UNVERIFIED]. The app has no client-side routes, so this only means a mistyped path opens the app. No `_redirects` file is used.

**Tested locally, not on Cloudflare.** `scripts/pages-serve.ts` serves each build with the `_headers` file read from `public/` on every request. `apps/app/e2e/csp.spec.ts` proves that setup, the ladder, the reader (its Web Worker included) and delete-all work under the app's CSP with no violation, that the SPA fallback answers an unknown path, and that a deliberate `fetch` to another origin is blocked by `connect-src`. `apps/site/e2e/csp.spec.ts` proves that the page and the 3D scene after the first interaction load under the site's CSP, and that the same probe is blocked [EVIDENCE: `npm run test:e2e`]. The local server is a stand-in: whether Cloudflare applies the file identically is [UNVERIFIED] until §5 is done on the first deploy.

## 5. Check the first deploy (two minutes)

1. Open the `*.pages.dev` URL in Edge or Chrome → DevTools → **Network** → reload → click the document request → **Response headers**: the CSP, Permissions-Policy, Referrer-Policy and `cache-control: no-cache` must be there, exactly as in `_headers`.
2. Click a file under `/assets/` (or `/_astro/`): `cache-control: public, max-age=31536000, immutable`.
3. **Console**: no "Refused to …" CSP messages while you use the app (set up a deal, read a reply, delete everything) or scroll the site until the 3D scene starts.
4. Nothing else may appear in the Network list: every request is to the same `*.pages.dev` host.

If step 3 shows a CSP error, **do not** loosen the policy with `'unsafe-inline'` or `'unsafe-eval'`: roll back (§7) and fix the cause.

## 6. Preview vs production; custom domain later

- **Production** = the `main` branch, served at `<project>.pages.dev`.
- **Preview** = every other branch and pull request, at `<hash>.<project>.pages.dev` and `<branch>.<project>.pages.dev`. Preview URLs are public to anyone who has them [UNVERIFIED]. Settings → Builds → **Preview branch deployments**: choose *None* or a custom list if you do not want every branch online [HYPOTHESIS: recommended until the owner decides].
- **Custom domain (later, owner decision)**: project → **Custom domains** → **Set up a custom domain** → follow the DNS steps. The `_headers` file applies to the custom domain too. If the domain's zone is on Cloudflare, keep **Email Address Obfuscation**, **Rocket Loader** and **Web Analytics** off for it: each injects a script that the CSP blocks, and analytics is not allowed anyway (§8).

## 7. Roll back

Project → **Deployments** → find the last good production deployment → **⋯** → **Rollback to this deployment** → confirm. It is instant and changes no code; fix the cause on a branch, then merge to `main` for a new production build. To pause automatic deploys while fixing: Settings → Builds → **Configure Production deployments** → off [UNVERIFIED: label].

## 8. What NOT to do

- **No secrets in the client.** Anything in a `VITE_*` or `PUBLIC_*` variable, or in any file under `apps/*/src`, ends up in public JavaScript. The app and site need no keys; add no environment variables except `NODE_VERSION`.
- **No analytics, no tracking, no third-party scripts**: not Cloudflare Web Analytics, not a tag manager, not a font CDN. Claims C3/C4 and the privacy tests depend on every request being same-origin [EVIDENCE: docs/product/11_claims_register.md; apps/app/e2e/privacy.spec.ts].
- **No `'unsafe-inline'` / `'unsafe-eval'`**, and no CSP edits made only in the dashboard: the policy lives in `_headers` and is tested.
- **No Pages Functions** for either project: reading stays on the device (D10a). The only server code is the separate opt-in API Worker (`apps/worker`, track T4), which never receives the client's message.
- **No API token in the repository.** The proposed preview workflow (§10) reads it from repository secrets that only the owner sets.
- Do not ship `docs/product/reference/concept_hero.png` or anything from `ml/gold/data/`; neither is in a build output [EVIDENCE: apps/site/public, apps/app/public].

## 9. Smoke test against the live URLs

`scripts/smoke-deployed.mjs` runs after every deploy:

```bash
node scripts/smoke-deployed.mjs --app <app url> [--site <site url>] [--worker <worker url>]
```

It checks:

- **App headers**: the document has the CSP (no `'unsafe-inline'`, no plain `'unsafe-eval'`; `default-src`, `object-src`, `frame-ancestors`, `manifest-src` as in `_headers`), `nosniff`, `no-referrer`, the Permissions-Policy and `no-cache`; a hashed `/assets/*.js` file is `immutable`; `sw.js` is `no-cache`. With `--worker`, `connect-src` must allow the Worker origin.
- **Ladder in a browser** (Playwright Chromium, service worker blocked so the network copy is tested): fill the setup (7 days, 18 billable days, ₹90,000 a month, ₹3,000 costs), see "Your price ladder", the floor and the rung prices, with no CSP violation, no page error and no request to another origin except the Worker.
- **OCR worker** (track T1): if the build references an `assets/ocr.worker*.js`, start it in the page under the live CSP and require no error. Until T1 lands it prints `SKIP` with that reason.
- **Site headers** (`--site`): the same header checks on the showcase.
- **Worker** (`--worker`): `GET /health` is 200; `POST /v1/draft` answers 4xx to an empty object, to non-JSON and to an unknown field; a CORS preflight from a foreign origin is not allowed (no `*`, no echo) and one from the app origin is.

It posts only deliberately invalid probes, never client text. Exit code 1 on any failure.

**Output, 2026-12-07, first deploy (`bac1770`):**

```text
PASS app headers (200, CSP + 4 headers, /assets/index-9w-oA8cp.js immutable, sw.js no-cache)
PASS app ladder computes (floor shown, ₹52,500 / ₹45,600 / ₹38,000)
SKIP app OCR worker starts: this build has no OCR worker yet (track T1 not landed)
PASS site headers (200, CSP + 4 headers)
SKIP worker /health: no --worker given
SKIP worker /v1/draft rejects bad input: no --worker given
SKIP worker CORS locked: no --worker given

all checks passed
```

**Offline (PWA).** The service worker precaches the page, every bundled script and style (the analyser Worker included), the icon and the manifest: the whole core flow (setup, ladder, paste, analyse, playbook, draft) works offline after the first visit. Files under `/ocr/` (tesseract engine, wasm, language data; track T1) are excluded from the precache and cached on first use (`CacheFirst`, cache `molbhav-ocr`) [EVIDENCE: apps/app/vite.config.ts; `npm run build -w apps/app` lists 7 precache entries, none under `/ocr/`].

**Output, 2026-12-08, first Worker deploy (`dc17e41`, app still at `bac1770`):**

```text
FAIL app headers: connect-src does not allow the Worker origin https://molbhav-worker.molbhav.workers.dev
PASS app ladder computes (floor shown, ₹52,500 / ₹45,600 / ₹38,000)
SKIP app OCR worker starts: this build has no OCR worker yet (track T1 not landed)
PASS site headers (200, CSP + 4 headers)
PASS worker /health (200 {"ok":true,"version":"0.1.0"})
PASS worker /v1/draft rejects bad input (4xx for all probes: 400, 400, 400)
FAIL worker CORS locked: app origin not allowed (got null)

2 check(s) failed
```

Both failures are expected at this point. The deployed app predates the CSP change below. The Worker skeleton sends no CORS headers yet: track T4 adds them. A foreign origin is already refused, because nothing is allowed.

**App CSP for OCR and the Worker** [EVIDENCE: apps/app/public/_headers]:

- `script-src 'self' 'wasm-unsafe-eval'`: lets tesseract.js (track T1) compile its WebAssembly. Plain `'unsafe-eval'` stays forbidden. No `blob:` is needed: the OCR Worker and its files under `/ocr/` are same-origin, so `worker-src 'self'` is enough.
- `connect-src 'self' https://molbhav-worker.molbhav.workers.dev`: the opt-in "Improve wording" call (T4). Every other origin is still blocked.

## 10. Preview deploys from GitHub Actions (proposed)

A workflow that deploys every pull request as a Pages preview and `main` to production is in its own pull request from `phase-t7x-preview-workflow` (`.github/**` is locked for tracks). It needs two repository secrets, set by the owner:

- `CLOUDFLARE_API_TOKEN`: an API token scoped to **Account → Cloudflare Pages → Edit** (and **Workers Scripts → Edit** if the Worker is deployed from CI later), for this one account only.
- `CLOUDFLARE_ACCOUNT_ID`: the account id (not a secret in itself, kept as a secret so it is not in the repository).
