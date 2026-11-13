import { gunzipSync } from "node:zlib";

/**
 * Tiny, fixed test asset: 18 seconds of synthetic silence, Opus in streaming
 * WebM with no container duration. Contains no user recording or metadata.
 * Embedded so production needs only the real decoding path, not an encoder,
 * a fixture download, or access to development-only files.
 */
export function eighteenSecondStreamingWebm() {
  return gunzipSync(Buffer.from(
    "H4sIAAAAAAAAA+3R60vTURzH8d9vWhkVdlvZDa0oauRwkXYhZfu5hUJLa9MKlNJtTklLWesCBTvb3AYqKCUkKpszI3MJkQtDhUUXjJIKCntQlNDYkx50pXqQ9tvcp/Qf6MHhHBi8vuywfTnv1Zp33V7BRXjhh/j5QhKFryRJsDvPmsprBLc41hNJis5m5qemzxJt++k+7VCDrs8pze+t0AVI1/S0Qt9/QpyeaIcaxWmp/r5ZF7DzmR95LnYquf90olv1yMZvOZIFpdbWuL/sTEWWQr5TrsjIOKyaNUY3DvfH9ysZJ7zloUcqu7Yp3D63roNwG4IdDutJo4dwLpfqWEFhka74hsMg9xUPORMfDHAOIplo8RI+6FE+U8Z+otxIFhv8lwpqrZY8U5mR53fxtpzYN9HXeG2xeA0hm3m0TdPt1hzILVBrDqndsxayWG4bQg2Gf1uYR/0zL7eKlw3iZcVu8bYirbqq/JT4X6m5d6yq4Qjhut2E42yDU5NRSIGtQDZwEDAB54EmoAsIAo+Bt8DnOPg5wCogHVABRUAVcBFoAXqAu8AYMAF8j0MyH1gHKAANcBSoAQjQCvQCI8ALIAz8iiNhEbAeyATygVKgDqgH2oCbwL0oYgUfRewJr2YlXA5sAfYChYAROAc0Aj5gABgF3gCf8KyJQAqwDVACeqASuAA0A1eBQeAp8B74hmdNAtYCGYAaOAJUAzbgMnAdGAaeAx+An3jxhUAasAPIA0qAWsAJXAECQAh4ObPlvBHWkpaWC3pYS1paJjexlrS0XGZlLWlpubKUtaSl5RoNa0lLy9R01pKWlhulrCUtLTf/Zi1paSkLs5a0tJSPsZa0tNweZC1paZnVyVrS0nJPPWtJS8ucGtaSlpZCEWtJQ0tvxL4v+29KX3NXNCYn0up3cmOTx/8AUYjJ7jQiAAA=",
    "base64",
  ));
}
