/**
 * The database client hands back its errors as plain objects, so a screen that shows
 * `err instanceof Error ? err.message : …` could only say "Unknown error". This makes a real
 * Error of it, with the code and details kept for the callers that check them.
 */
export function dbError(error: { message: string }): Error {
  return error instanceof Error ? error : Object.assign(new Error(error.message), error);
}
