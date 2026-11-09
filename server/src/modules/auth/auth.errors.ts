/** A failure the app can show. `code` maps to a localized message. */
export class AuthError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
  }
}
