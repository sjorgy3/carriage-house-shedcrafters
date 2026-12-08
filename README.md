# Carriage House ShedCrafters

Public website plus a private admin portal (a simple CRM) for the business, hosted on AWS.

- **Website**: `public/` (home page with the 3D shed designer, gallery and quote form, plus landing pages)
- **Admin portal**: `/admin`, a Next.js app
  - **Contacts**: every website quote request is saved automatically (and still emailed to carriagehousesheds@gmail.com), with whether the person **opted in** to being contacted (and when). Add phone, text and referral leads by hand. Search, filter and export to CSV.
  - **Jobs**: schedule jobs with start and end dates. Each one is added to **Google Calendar** as an all-day event and kept up to date.
  - **Finances**: quoted price, expenses by category, payments received, balance due and profit for each job, plus yearly totals on the dashboard.
  - **Users**: anyone can create an account, but they see nothing until an admin approves them.

## How it runs on AWS (us-west-2)

| Piece | Service | Defined in |
| --- | --- | --- |
| Website, admin pages, `/api/leads` | Amplify Hosting (Next.js) | `amplify.yml` |
| Database | RDS PostgreSQL 17, db.t4g.micro, encrypted, 7-day backups | `infra/stack.yml` |
| Logins | Cognito user pool with the hosted sign-in page | `infra/stack.yml` |
| Database password | Secrets Manager (managed by RDS) | `infra/stack.yml` |

Amplify can't reach a private network, so the database accepts connections from the internet. It only allows TLS connections, the app checks the server's certificate (`lib/rds-ca.ts`), and the password is a generated secret. Roughly $18–20 a month.

## How quote requests flow
When someone submits a quote form, the page sends it two ways at once:
1. **Email** to carriagehousesheds@gmail.com through the Google Apps Script in [`lead-email/`](lead-email/Code.gs).
2. **Saved as a contact** in the admin portal through `/api/leads`.

The customer sees "Thanks! We'll reach out soon." if either one works.

## Setup

All commands use the `carriage` AWS profile. Sign in with `aws login --profile carriage`.

### 1. Database and logins
```bash
aws cloudformation deploy --profile carriage --region us-west-2 \
  --stack-name carriage-crm --template-file infra/stack.yml \
  --parameter-overrides AppUrl=https://www.carriagehousesheds.com ExtraAppUrl=https://main.xxxx.amplifyapp.com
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

### 3. Hosting (Amplify)
1. In the Amplify console, **Create app → GitHub**, pick this repo and branch. Amplify reads `amplify.yml`.
2. Add the environment variables from `.env.example`, with `APP_URL` set to the site's address.
3. Put the Amplify address in the stack's `ExtraAppUrl` (step 1) so sign-in works there.
4. Once it checks out, add `carriagehousesheds.com` under **Hosting → Custom domains**. Amplify shows the DNS records to enter at Wix (**Domains → Manage DNS records**), replacing the GitHub Pages records. Then turn off GitHub Pages.

### 4. Inviting people
Send someone an invite email with a temporary password. On first sign-in they choose their own password:
```bash
aws cognito-idp admin-create-user --profile carriage --region us-west-2 \
  --user-pool-id <UserPoolId> --username person@example.com --desired-delivery-mediums EMAIL \
  --user-attributes Name=email,Value=person@example.com Name=email_verified,Value=true Name=name,Value="Their Name"
```
Emails listed in `ADMIN_EMAILS` get full access on first sign-in. Anyone else waits until an admin clicks **Make admin** on the **Users** page. People can also choose **Create an account** at `/admin/login` themselves, and they wait for approval the same way.

## Developing locally
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
```
