# Quote form texts

Texts each website quote request to the number in `wrangler.toml` (`LEAD_TO`).

1. In Telnyx, buy a number, put it on a messaging profile, and register it for texting
   (toll-free verification or 10DLC). US carriers block texts from unregistered numbers.
2. From this folder, run:
   - `npx wrangler login`
   - `npx wrangler secret put TELNYX_API_KEY`
   - `npx wrangler secret put TELNYX_FROM` (the Telnyx number, like `+18015550100`)
   - `npx wrangler deploy`
3. Put the `workers.dev` address it prints into `formEndpoint` in `../index.html`.

Never commit the API key.
