/// <reference path="./.sst/platform/config.d.ts" />

// Hosting for the website and admin portal on AWS (us-west-2), deployed with `npx sst deploy`.
// The database and logins live in infra/stack.yml (CloudFormation); this file only hosts the app.
export default $config({
  app(input) {
    return {
      name: "carriage-house",
      home: "aws",
      // Keep everything if the production stage is ever removed by accident.
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: input?.stage === "production",
      providers: { aws: { region: "us-west-2" } }, // credentials come from scripts/sst.sh
    };
  },
  async run() {
    // Set once per stage with: npx sst secret set <Name> <value> --stage <stage>
    const cognitoClientSecret = new sst.Secret("CognitoClientSecret");
    // Claude API key for reading receipts. Until it's set, receipts are saved and items are entered by hand.
    const anthropicApiKey = new sst.Secret("AnthropicApiKey", "not-set");
    // Reading ad numbers: a Google Cloud OAuth client (Google Ads + Analytics). Until it's set, the
    // Marketing page explains how to connect. Developer tokens were retired by Google (Sep 2026); the
    // secret is optional and only sent if set.
    const googleOAuthClientId = new sst.Secret("GoogleOAuthClientId", "not-set");
    const googleOAuthClientSecret = new sst.Secret("GoogleOAuthClientSecret", "not-set");
    const googleAdsDeveloperToken = new sst.Secret("GoogleAdsDeveloperToken", "not-set");
    // Lets the nightly job call the site, and encrypts saved ad tokens. Random; set once.
    const cronSecret = new sst.Secret("CronSecret");

    // The database from infra/stack.yml. RDS changes its password every week, so the site looks it up in
    // Secrets Manager when it connects. Never save a copy of the password here.
    const database = aws.rds.getInstanceOutput({ dbInstanceIdentifier: "carriage-crm" });
    const dbSecretArn = database.masterUserSecrets.apply((s) => s[0].secretArn);

    // Receipt photos and PDFs. Private; the app streams them to signed-in admins.
    const receipts = new sst.aws.Bucket("Receipts");

    const isProd = $app.stage === "production";
    const site = new sst.aws.Nextjs("Site", {
      link: [receipts],
      permissions: [
        { actions: ["secretsmanager:GetSecretValue"], resources: [dbSecretArn] },
        { actions: ["ses:SendEmail"], resources: ["arn:aws:ses:us-west-2:965296182902:identity/carriagehousesheds.com"] },
      ],
      // Browsers check for a newer copy on every visit, so nobody sees the old site after a deploy.
      // CloudFront still keeps files for a day, and each deploy clears them.
      assets: { nonVersionedFilesCacheHeader: "public,max-age=0,s-maxage=86400,must-revalidate" },
      // Reading a receipt with Claude can take a while. 60 seconds is CloudFront's limit.
      server: { timeout: "60 seconds", memory: "1536 MB" },
      // DNS for the domain is in Route 53 (registered at Wix, nameservers point to AWS).
      // The bare domain redirects to www.
      domain: isProd
        ? {
            name: "www.carriagehousesheds.com",
            redirects: ["carriagehousesheds.com"],
            aliases: ["admin.carriagehousesheds.com"],
            dns: sst.aws.dns({ override: true }),
          }
        : undefined,
      environment: {
        DB_HOST: database.address,
        DB_SECRET_ARN: dbSecretArn,
        ...(isProd ? { QUOTE_EMAIL_FROM: "Carriage House Sheds <quotes@carriagehousesheds.com>" } : {}),
        COGNITO_CLIENT_SECRET: cognitoClientSecret.value,
        ANTHROPIC_API_KEY: anthropicApiKey.value,
        GOOGLE_OAUTH_CLIENT_ID: googleOAuthClientId.value,
        GOOGLE_OAUTH_CLIENT_SECRET: googleOAuthClientSecret.value,
        GOOGLE_ADS_DEVELOPER_TOKEN: googleAdsDeveloperToken.value,
        CRON_SECRET: cronSecret.value,
        RECEIPTS_BUCKET: receipts.name,
        COGNITO_DOMAIN: "https://carriage-house-sheds-admin.auth.us-west-2.amazoncognito.com",
        COGNITO_USER_POOL_ID: "us-west-2_tbR1MxemT",
        COGNITO_CLIENT_ID: "58mbn43a8752a2pfanfipgvb41",
        ADMIN_EMAILS: "carriagehousesheds@gmail.com,spencercjorgensen@gmail.com,clayton.jorgensen@gmail.com,bryce.jorgensen63@gmail.com",
        GOOGLE_CALENDAR_TIMEZONE: "America/Denver",
        ...(process.env.APP_URL ? { APP_URL: process.env.APP_URL } : {}),
      },
    });

    // Every night, pull the last 30 days from Google Ads, Meta and Google Analytics
    new sst.aws.CronV2("AdSync", {
      schedule: "cron(0 4 * * ? *)",
      timezone: "America/Denver",
      function: {
        handler: "jobs/ad-sync.handler",
        timeout: "90 seconds",
        environment: { SITE_URL: isProd ? "https://www.carriagehousesheds.com" : site.url, CRON_SECRET: cronSecret.value },
      },
    });

    return { url: site.url };
  },
});
