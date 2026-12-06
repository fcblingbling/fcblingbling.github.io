# Cloudflare scheduler

This Worker dispatches the existing GitHub Actions workflows on Cloudflare Cron
Triggers. Cron expressions use UTC; the hourly lottery window is filtered to
Finland local time (`Europe/Helsinki`), including daylight saving time.

| Schedule | Workflow | Action |
| --- | --- | --- |
| `05:00 UTC` | `deploy.yml` | Fetch Facebook posts, then test and deploy |
| `06:00 UTC` | `lottery.yml` | Morning lottery update |
| `14:00-20:00 Europe/Helsinki` | `lottery.yml` | Hourly lottery update |

The hourly trigger runs at `11:00-18:00 UTC`; the Worker skips ticks outside
the Finland-local window.

## Deploy

1. Create a GitHub App with **Actions: Read and write** repository permission,
   then install it on this repository only. Generate a private key for the App.
2. Convert the downloaded RSA private key to PKCS#8 format:

   ```sh
   openssl pkcs8 -topk8 -nocrypt \
     -in "$HOME/github-app-private-key.pem" \
     -out "$HOME/github-app-private-key-pkcs8.pem"
   ```

3. Log in to your Cloudflare account with Wrangler (`wrangler login` opens a
   browser for authorization), then store the App ID, installation ID, and
   converted private key as Worker secrets. The IDs are not credentials, but
   storing them as secrets keeps environment-specific values out of the
   repository:

   ```sh
   npx wrangler login
   npx wrangler secret put GITHUB_APP_ID --config cloudflare/scheduler/wrangler.jsonc
   npx wrangler secret put GITHUB_INSTALLATION_ID --config cloudflare/scheduler/wrangler.jsonc
   npx wrangler secret put GITHUB_APP_PRIVATE_KEY --config cloudflare/scheduler/wrangler.jsonc \
     < "$HOME/github-app-private-key-pkcs8.pem"
   ```

4. Deploy the Worker and its schedules:

   ```sh
   npx wrangler deploy --config cloudflare/scheduler/wrangler.jsonc
   ```

## Test locally

Create the ignored `cloudflare/scheduler/.dev.vars` with your App ID and
installation ID:

```dotenv
GITHUB_APP_ID="your-app-id"
GITHUB_INSTALLATION_ID="your-installation-id"
```

Append the converted private key as an escaped value:

```sh
node >> cloudflare/scheduler/.dev.vars <<'NODE'
const { readFileSync } = require("node:fs");
const pem = readFileSync(
  `${process.env.HOME}/github-app-private-key-pkcs8.pem`,
  "utf8",
).trim();
console.log(`GITHUB_APP_PRIVATE_KEY=${JSON.stringify(pem)}`);
NODE
```

Start the local scheduler and simulate the lottery cron:

```sh
npx wrangler dev --config cloudflare/scheduler/wrangler.jsonc --test-scheduled
```

In another terminal:

```sh
curl --get --data-urlencode 'cron=0 6 * * *' \
  http://localhost:8787/cdn-cgi/local/scheduled
```

With valid credentials, this dispatches the real lottery workflow. Use
`cron=0 5 * * *` to dispatch the deploy workflow instead; either workflow may
commit changes and deploy the site. Without `.dev.vars`, the handler reports
missing bindings, which safely tests only the local trigger and cron mapping.

The GitHub workflows remain manually dispatchable. The deploy workflow's
`fetch_facebook` input defaults to `false` for manual runs; you can enable it
when dispatching manually. The daily Cloudflare trigger sets it to `true`.
