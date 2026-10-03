/** Demo grants are for local development and tests. Production requires payment. */
export function demoBillingAllowed() {
  return process.env.NODE_ENV !== "production"
}
