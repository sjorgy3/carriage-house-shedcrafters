import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { EXPENSE_CATEGORIES } from "./constants";

// Receipt files live in a private S3 bucket (RECEIPTS_BUCKET). Claude reads each one into
// line items that become the job's expenses.

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"] as const;
export const MAX_RECEIPT_BYTES = 4.5 * 1024 * 1024; // Lambda request bodies top out around 6 MB

let s3: S3Client | null = null;
const bucket = () => process.env.RECEIPTS_BUCKET || "";
const storage = () => (s3 ??= new S3Client({ region: process.env.AWS_REGION || "us-west-2" }));

export const storageConfigured = () => Boolean(bucket());

export async function saveReceiptFile(key: string, body: Uint8Array, type: string) {
  await storage().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: type, ServerSideEncryption: "AES256" }));
}

export async function loadReceiptFile(key: string) {
  const res = await storage().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  return { bytes: await res.Body!.transformToByteArray(), type: res.ContentType || "application/octet-stream" };
}

export async function deleteReceiptFile(key: string) {
  await storage().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

// ---------- Reading receipts with Claude ----------

const apiKey = () => {
  const k = process.env.ANTHROPIC_API_KEY || "";
  return k.startsWith("sk-") ? k : "";
};
export const readerConfigured = () => Boolean(apiKey());

const Item = z.object({
  description: z.string().describe("What was bought, cleaned up and readable, e.g. '2x4x8 SPF stud' or 'Deck screws 5 lb'"),
  quantity: z.number().nullable().describe("How many, if shown"),
  unit_price: z.number().nullable().describe("Price for one, if shown"),
  amount: z.number().describe("Line total in dollars after any discount on this line. Negative for an order-wide discount line."),
  category: z.enum(EXPENSE_CATEGORIES).describe("Best fit for a shed-building business"),
});

const ReceiptReading = z.object({
  is_receipt: z.boolean().describe("False if this isn't a receipt, invoice or bill"),
  vendor: z.string().nullable().describe("Store or company name, e.g. 'Home Depot'"),
  purchased_on: z.string().nullable().describe("Purchase date as YYYY-MM-DD"),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable().describe("Amount actually charged"),
  items: z.array(Item),
  note: z.string().nullable().describe("Short note for the owner if something is unclear: blurry, cut off, totals don't add up. Null if all is clear."),
});
export type ReceiptReading = z.infer<typeof ReceiptReading>;

const SYSTEM = `You read receipts, invoices and bills for Carriage House ShedCrafters, a small business in Utah that builds custom sheds, workshops and backyard offices. Each receipt is an expense on one job.

List every purchased line item. Use clear, readable descriptions (expand store abbreviations when you're confident, e.g. "2X4-8 SPF" -> "2x4x8 SPF stud"). Put the line's total in amount.

Add sales tax, delivery fees, bag or core fees and similar charges as their own lines, so the items add up to the total charged. Apply a discount to the line it belongs to; for a discount on the whole order, add a line with a negative amount.

Categories: materials (lumber, siding, roofing, hardware, paint, concrete), tools (tools bought for the job), equipment (equipment rental), fuel (gas, diesel), delivery (delivery or freight charges), labor, subcontractor, permits (permit and inspection fees), other.

If a value isn't on the receipt, use null rather than guessing. If the image isn't a receipt, set is_receipt to false and leave items empty.`;

let client: Anthropic | null = null;

export async function readReceipt(bytes: Uint8Array, type: string): Promise<ReceiptReading> {
  client ??= new Anthropic({ apiKey: apiKey(), timeout: 50_000, maxRetries: 1 });
  const data = Buffer.from(bytes).toString("base64");
  const file: Anthropic.Beta.BetaContentBlockParam =
    type === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: type as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data } };

  const res = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // if a request is declined, the API retries it on a fallback model
    output_config: { effort: "low", format: betaZodOutputFormat(ReceiptReading) },
    system: SYSTEM,
    messages: [{ role: "user", content: [file, { type: "text", text: "Read this receipt." }] }],
  });

  if (res.stop_reason === "refusal") throw new Error("Claude couldn't read this one. Enter the items by hand.");
  if (res.stop_reason === "max_tokens") throw new Error("This receipt is too long to read in one go. Try a photo of each part.");
  if (!res.parsed_output) throw new Error("Couldn't make sense of the reading. Try again or enter the items by hand.");
  return res.parsed_output;
}

/** Friendly text for errors from S3 or the Claude API. */
export function readError(e: unknown) {
  if (e instanceof Anthropic.RateLimitError) return "Too many receipts at once. Wait a minute and try again.";
  if (e instanceof Anthropic.AuthenticationError) return "The Claude API key isn't valid. Ask Spencer to check it.";
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "Reading took too long. Try again.";
  if (e instanceof Anthropic.APIError) return `Claude API error (${e.status ?? "network"}). Try again.`;
  return e instanceof Error ? e.message : "Something went wrong.";
}
