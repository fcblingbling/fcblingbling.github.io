# Cloudflare scheduler

This Worker dispatches the existing GitHub Actions workflows on Cloudflare Cron
Triggers. All cron expressions use UTC.

| Schedule (UTC) | Workflow | Action |
| --- | --- | --- |
| `0 5 * * *` | `deploy.yml` | Fetch Facebook posts, then test and deploy |
| `0 */4 * * *` | `lottery.yml` | Update the lottery and deploy if it changed |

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

The GitHub workflows remain manually dispatchable. The deploy workflow's
`fetch_facebook` input is enabled only by the daily Cloudflare trigger.
