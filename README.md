# Carriage House ShedCrafters

Public website plus a private admin portal (a simple CRM) for the business, hosted on AWS.

- **Website**: `public/` (home page with the 3D shed designer, gallery and quote form, plus landing pages)
- **Admin portal**: `/admin`, a Next.js app
  - **Contacts**: every website quote request is saved automatically (and still emailed to carriagehousesheds@gmail.com), with whether the person **opted in** to being contacted (and when). Add phone, text and referral leads by hand. Search, filter and export to CSV.
  - **Leads**: every new contact waits in a to-do list until someone ticks **Reached out** or **crosses it off**. The dashboard shows who's been waiting longest.
  - **Job tracker**: each job has Overview, Expenses and Payments tabs. On Expenses, take a photo of a receipt or pick one from Photos (or a PDF), and Claude lists every item on it as an expense on that job. Lines can be fixed, added or entered by hand.
  - **Calendar**: a month view of scheduled jobs, plus a private feed anyone on the team can add to Google Calendar. Jobs can also be pushed to a shared Google Calendar (step 2 below).
  - **Marketing**: visitors, where they came from (Google Ads, search, social...), what they tap, where they leave, quote-form drop-off, and cost per lead from ad spend entered each month. The website's `public/analytics.js` sends visits and taps to `/api/t` (no names or IP addresses), skipping bots and browsers that have signed in to the admin portal. It also still reports to Google Analytics and Google Ads.
  - **Finances**: quoted price, expenses by category, payments received, balance due and profit for each job, plus yearly totals on the dashboard.
  - **Users**: anyone can create an account, but they see nothing until an admin approves them.

## How it runs on AWS (us-west-2)

| Piece | Service | Defined in |
| --- | --- | --- |
| Website, admin pages, `/api/leads` | CloudFront + Lambda + S3, deployed with [SST](https://sst.dev) (OpenNext) | `sst.config.ts` |
| Database | RDS PostgreSQL 17, db.t4g.micro, encrypted, 7-day backups | `infra/stack.yml` |
| Logins | Face ID / fingerprint and Google (`lib/passkeys.ts`, `lib/google-login.ts`), or email and password through a Cognito user pool | `infra/stack.yml` |
| Domain | Registered at Wix; DNS in Route 53 (Wix nameservers point to AWS). `carriagehousesheds.com` redirects to `www` | `sst.config.ts` |
| Receipt photos | Private S3 bucket, encrypted; the app streams files to signed-in admins | `sst.config.ts` |
| Receipt reading | Claude API (`claude-opus-5-5`), key in the `AnthropicApiKey` secret | `lib/receipts.ts` |
| Database password | Secrets Manager. RDS changes it every week, so the site looks it up for each new connection; never save a copy | `infra/stack.yml`, `lib/db-config.ts` |

The app's Lambda functions run outside a VPC, so the database accepts connections from the internet. It only allows TLS connections, the app checks the server's certificate (`lib/rds-ca.ts`), and the password is a generated secret. Moving the functions into a VPC (SST's `vpc` option, plus a NAT) would let the database go private. Roughly $18–20 a month.

## How quote requests flow
When someone submits a quote form, the page sends it two ways at once:
1. **Email** to carriagehousesheds@gmail.com through the Google Apps Script in [`lead-email/`](lead-email/Code.gs).
2. **Saved as a contact** in the admin portal through `/api/leads`.

The customer sees "Thanks! We'll reach out soon." if either one works. If they left an email, the site also sends them a short "we got your request" reply from `quotes@carriagehousesheds.com` (`lib/quote-reply.ts`), at most once every 6 hours. That address only sends; replies go to the business Gmail. The domain is set up for Amazon SES in `infra/email.yml` (stack `carriage-email`).

## Setup

All commands use the `carriage` AWS profile. Sign in with `aws login --profile carriage`.

### 1. Database and logins
```bash
aws cloudformation deploy --profile carriage --region us-west-2 \
  --stack-name carriage-crm --template-file infra/stack.yml \
  --parameter-overrides AppUrl=https://www.carriagehousesheds.com ExtraAppUrl=https://admin.carriagehousesheds.com
aws cloudformation describe-stacks --profile carriage --region us-west-2 --stack-name carriage-crm --query 'Stacks[0].Outputs'
```
Fill in `.env.local` from the outputs (see [`.env.example`](.env.example)). The database password is in the `DbSecretArn` secret, and the Cognito client secret comes from `aws cognito-idp describe-user-pool-client`.

Then create the tables:
```bash
npm install
npm run db:migrate
```

### 2. Google Calendar (optional)
1. At [console.cloud.google.com](https://console.cloud.google.com), create a project and **enable the Google Calendar API**.
2. **IAM & Admin → Service Accounts → Create**, then **Keys → Add key → JSON**.
3. In Google Calendar (signed in as the business), share the calendar with the service account's email and choose **Make changes to events**.
4. Set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_CALENDAR_ID` and `GOOGLE_CALENDAR_TIMEZONE`.

### 3. Hosting (SST)
`npm run sst -- …` runs SST with the `carriage` profile (see `scripts/sst.sh`). Non-secret settings live in `sst.config.ts`. Store the secrets once per stage:
```bash
npm run sst -- secret set CognitoClientSecret '…' --stage production
npm run sst -- secret set AnthropicApiKey 'sk-ant-…' --stage production   # optional: turns on receipt reading
npm run sst -- deploy --stage production
```
The production stage serves www.carriagehousesheds.com (and admin.carriagehousesheds.com), and SST creates its certificate and DNS records in Route 53. Other stages get only a CloudFront address; put it in the stack's `ExtraAppUrl` (step 1) so sign-in works there.

`scripts/sst.sh` also installs three WebAssembly packages that Next 16's image optimizer needs before OpenNext can bundle it. npm skips them on a Mac, so they're not in `package.json`.

The domain's `www` record must not be a CNAME to another provider while a certificate is issued: ACM follows the CNAME and obeys that provider's CAA records.

### 4. Deploying from GitHub
Everyday deploys run in GitHub Actions (`.github/workflows/deploy.yml`), so nobody has to sign in to AWS. Push to `admin-portal`, then start one from the repository's **Actions → Deploy to production → Run workflow** (choose the `admin-portal` branch), or:
```bash
gh workflow run deploy.yml --ref admin-portal
```
It runs the tests, deploys the production stage, then checks the live site. If the tests fail, nothing is deployed. GitHub only shows the **Run workflow** button while `deploy.yml` is also on the default branch (`main`); the version that runs is the one on `admin-portal`.

There are no AWS keys in GitHub. Each run gets one-hour credentials for the `carriage-house-github-deploy` role, which only trusts this repository's `admin-portal` branch, so anyone who can push to that branch can deploy. The role is defined in `infra/github-deploy.yml`:
```bash
aws cloudformation deploy --profile carriage --region us-west-2 --capabilities CAPABILITY_NAMED_IAM \
  --stack-name carriage-github-deploy --template-file infra/github-deploy.yml
```
The role can only update what already exists. If a change to `sst.config.ts` adds an AWS resource, or changes permissions, secrets, the domain or the nightly schedule, the GitHub deploy stops with `AccessDenied`. Deploy that change once from a computer (step 3).

### 5. Inviting people
Send someone an invite email with a temporary password. On first sign-in they choose their own password:
```bash
aws cognito-idp admin-create-user --profile carriage --region us-west-2 \
  --user-pool-id us-west-2_tbR1MxemT --username person@example.com --desired-delivery-mediums EMAIL \
  --user-attributes Name=email,Value=person@example.com Name=email_verified,Value=true Name=name,Value="Their Name"
```
Emails listed in `ADMIN_EMAILS` get full access on first sign-in. Anyone else waits until an admin clicks **Make admin** on the **Users** page. People can also choose **Create an account** at `/admin/login` themselves, and they wait for approval the same way.

**Quick sign-in:** after signing in once, the admin offers to turn on Face ID or a fingerprint (a passkey). Lost phones are removed under **Users → Your Face ID and fingerprint sign-in**. **Continue with Google** appears once `GoogleOAuthClientId` and `GoogleOAuthClientSecret` are set (see below); it matches people by their verified email, so they keep the same account. Both last 30 days per sign-in.

## Connecting ad accounts (Marketing → Ad accounts)

Spend, clicks and conversions are pulled from Google Ads, Google Analytics (GA4) and Meta every night at
4 am Mountain (the `AdSync` cron calls `/api/cron/ad-sync` with `CronSecret`), and whenever someone presses
**Sync now**. Access is read-only. Tokens are stored encrypted in the `settings` table.

**Google (Ads + Analytics), one-time setup:**
1. In Google Cloud, create a project. Enable the **Google Ads API**, **Google Analytics Data API** and
   **Google Analytics Admin API**.
2. Set up the OAuth consent screen (External, published). Then create an **OAuth client ID** (Web application) with
   these redirect URIs:
   - `https://www.carriagehousesheds.com/admin/connect/google/callback`
   - `https://admin.carriagehousesheds.com/admin/connect/google/callback`
   - `https://www.carriagehousesheds.com/admin/auth/google/callback` (Continue with Google on the login page)
   - `https://admin.carriagehousesheds.com/admin/auth/google/callback`
3. Google Ads API access: Google retired developer tokens on Sep 9, 2026. Access now belongs to the Cloud project
   that owns the OAuth client. In that project open **APIs & Services → Google Ads API** and request **Explorer
   access** (usually approved automatically; 2,880 operations a day, plenty for one nightly sync). Until it's
   granted, Google Ads spend, clicks and key events come in through Google Analytics, which is linked to the Ads
   account; only calls made straight from an ad need the Ads API. No manager account is needed.
4. Save the values (the `GoogleAdsDeveloperToken` secret is optional and ignored by Google):
   ```bash
   npm run sst -- secret set GoogleOAuthClientId <id> --stage production
   npm run sst -- secret set GoogleOAuthClientSecret <secret> --stage production
   npm run db:migrate   # adds ad_daily.calls
   npm run sst -- deploy --stage production
   ```
5. On the Marketing page, press **Connect Google**, sign in with an account that can see the ads account and the
   Analytics property, then pick both.

**Meta (Facebook/Instagram):** in Meta Business Settings → Users → System users, create a system user. Give it
the ad account, then generate a token with `ads_read`. On the Marketing page, paste the ad account ID
(`act_…`) and the token.

## Tests

`npm test` builds the app and runs about 125 automated tests against a throwaway Postgres database (Homebrew's `postgresql@18`, or `TEST_DATABASE_URL`). Nothing touches the real database, email, Google or AWS:

| Group | Folder | What it checks |
| --- | --- | --- |
| `unit` | `tests/unit` | Channel sorting (Google Ads, search, social…), money and date formatting |
| `api` | `tests/api` | Quote requests (`/api/leads`), click tracking (`/api/t`), admin access rules, the calendar feed |
| `e2e` / `mobile` | `tests/e2e` | A real Chrome, at computer and iPhone size: every page loads without errors and fits the screen, the gallery, the quote form (the email script is faked), click tracking end to end, and the admin portal (leads, job tracker, marketing, calendar) |

The 3D designer isn't covered by `npm test`: drawing it takes minutes on machines without a graphics card, such as GitHub's. Try designer changes in a browser before deploying. The live check only makes sure it loads.

Tests sign in with tokens made from a test key (`tests/support/auth.ts`); `lib/auth.ts` accepts that key only when `TEST_JWKS` is set and never on AWS.

`npm run test:smoke` checks the live site and never creates leads, emails or tracking data. `npm run sst -- deploy` runs `npm test` first and stops if anything fails, then runs the live check after a production deploy (`SKIP_TESTS=1` skips both, for emergencies). The GitHub deploy does the same (see "Deploying from GitHub").

Run one group with `npm test -- --project=api`, or reuse the last build with `npm test -- --no-build`.

## Developing locally
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
```
