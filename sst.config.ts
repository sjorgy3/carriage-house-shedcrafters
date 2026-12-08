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
    const databaseUrl = new sst.Secret("DatabaseUrl");
    const cognitoClientSecret = new sst.Secret("CognitoClientSecret");
    // Claude API key for reading receipts. Until it's set, receipts are saved and items are entered by hand.
    const anthropicApiKey = new sst.Secret("AnthropicApiKey", "not-set");

    // Receipt photos and PDFs. Private; the app streams them to signed-in admins.
    const receipts = new sst.aws.Bucket("Receipts");

    const isProd = $app.stage === "production";
    const site = new sst.aws.Nextjs("Site", {
      link: [receipts],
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
        DATABASE_URL: databaseUrl.value,
        COGNITO_CLIENT_SECRET: cognitoClientSecret.value,
        ANTHROPIC_API_KEY: anthropicApiKey.value,
        RECEIPTS_BUCKET: receipts.name,
        COGNITO_DOMAIN: "https://carriage-house-sheds-admin.auth.us-west-2.amazoncognito.com",
        COGNITO_USER_POOL_ID: "us-west-2_tbR1MxemT",
        COGNITO_CLIENT_ID: "58mbn43a8752a2pfanfipgvb41",
        ADMIN_EMAILS: "carriagehousesheds@gmail.com,spencercjorgensen@gmail.com,clayton.jorgensen@gmail.com,bryce.jorgensen63@gmail.com",
        GOOGLE_CALENDAR_TIMEZONE: "America/Denver",
        ...(process.env.APP_URL ? { APP_URL: process.env.APP_URL } : {}),
      },
    });

    return { url: site.url };
  },
});
