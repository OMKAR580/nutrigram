/**
 * Send a standardized JSON success response.
 */
export function sendSuccess(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
  });
}

/**
 * Send a standardized JSON error response without exposing internals.
 */
export function sendError(
  res,
  { statusCode = 500, code = "INTERNAL_ERROR", message = "Something went wrong", details }
) {
  const errorPayload = { code, message };
  if (details !== undefined) {
    errorPayload.details = details;
  }

  return res.status(statusCode).json({
    success: false,
    error: errorPayload,
  });
}

