export class ApplicationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 429 | 500 | 502 | 503,
    readonly code: string,
    /** Extra fields for the client, such as retryAfterSeconds. */
    readonly details: Record<string, string | number | null> = {},
  ) {
    super(message);
    this.name = "ApplicationError";
  }
}

export function applicationErrorResponse(error: unknown) {
  if (error instanceof ApplicationError) {
    const retryAfter = error.details.retryAfterSeconds;
    return Response.json(
      { ...error.details, error: error.message, code: error.code },
      {
        status: error.status,
        headers:
          typeof retryAfter === "number"
            ? { "retry-after": String(retryAfter) }
            : undefined,
      },
    );
  }
  throw error;
}
