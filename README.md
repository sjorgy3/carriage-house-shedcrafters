# Carriage House ShedCrafters

Public website plus a private admin portal (a simple CRM) for the business.

- **Website**: `public/index.html` (home page with the 3D shed designer, gallery and quote form), `public/images/`, `public/video/`
- **Admin portal**: `/admin`, built with Next.js and hosted on Vercel, with data in Supabase
  - **Contacts**: every website quote request is saved automatically (and still emailed to carriagehousesheds@gmail.com), with whether the person **opted in** to being contacted (and when). Add phone, text and referral leads by hand. Search, filter and export to CSV.
  - **Jobs**: schedule jobs with start and end dates. Each one is added to **Google Calendar** as an all-day event and kept up to date.
  - **Finances**: quoted price, expenses by category, payments received, balance due and profit for each job, plus yearly totals on the dashboard.
  - **Users**: anyone can create an account, but they see nothing until an admin approves them.

## How quote requests flow
When someone submits the quote form, the page sends it two ways at once:
1. **Email** to carriagehousesheds@gmail.com through the Google Apps Script in [`lead-email/`](lead-email/Code.gs). This already works today.
2. **Saved as a contact** in the admin portal through `/api/leads`.

The customer sees "Thanks! We'll reach out soon." if either one works. While the site is still on GitHub Pages there is no `/api`, so only the email goes out.

## One-time setup (about 20 minutes)

### 1. Supabase (database and logins)
1. Create a free project at [supabase.com](https://supabase.com). Choose the region closest to Utah (West US).
2. **SQL Editor → New query**: paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. **Authentication → URL Configuration**:
   - Site URL: your live address, e.g. `https://carriagehousesheds.com`
   - Redirect URLs: add `https://YOUR-DOMAIN/admin/auth/callback` (and the `*.vercel.app` address too)
4. **Project Settings → API**: copy the Project URL, the `anon` key and the `service_role` key for step 3.

### 2. Google Calendar (optional, but needed for calendar sync)
1. At [console.cloud.google.com](https://console.cloud.google.com), create a project and **enable the Google Calendar API**.
2. **IAM & Admin → Service Accounts → Create**. Open it, then **Keys → Add key → JSON** and download the file.
3. In Google Calendar (signed in as the business), go to **Settings → the calendar → Share with specific people**. Add the service account's email with **Make changes to events**.
4. Use `client_email` and `private_key` from the JSON file in step 3.

### 3. Vercel (hosting)
1. At [vercel.com](https://vercel.com), sign in with GitHub, **Add New → Project** and import this repository. Vercel detects Next.js automatically.
2. Add these **Environment Variables** (see [`.env.example`](.env.example)):

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key (secret) |
   | `ADMIN_EMAILS` | Comma-separated emails that become admins automatically |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from the JSON key |
   | `GOOGLE_PRIVATE_KEY` | `private_key` from the JSON key |
   | `GOOGLE_CALENDAR_ID` | The calendar's ID, usually the business Gmail address |
   | `GOOGLE_CALENDAR_TIMEZONE` | `America/Denver` |
3. Deploy. Every merge to `main` redeploys automatically.
4. Check everything on the `*.vercel.app` address first: the home page, a test quote, and signing in at `/admin`.
5. To move the domain, go to **Project → Settings → Domains** and add `carriagehousesheds.com` and `www.carriagehousesheds.com`. Vercel shows the DNS records to enter at Wix (**Domains → Manage DNS records**), replacing the GitHub Pages records. Once Vercel shows both as valid, turn off GitHub Pages in the repo settings.

### 4. First sign-in
Go to `https://YOUR-DOMAIN/admin`, choose **Create an account**, then confirm your email. Anyone listed in `ADMIN_EMAILS` gets full access straight away. Everyone else waits until an admin clicks **Make admin** on the **Users** page.

## Developing locally
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
```
