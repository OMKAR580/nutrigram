/**
 * Handle unmatched routes with a consistent 404 JSON response.
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: "Not Found",
    message: `Route ${req.method} ${req.originalUrl} does not exist.`,
  });
}

/**
 * Global error-handling middleware.
 */
export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    error: statusCode >= 500 ? "Internal Server Error" : "Request Error",
    message: err.message || "An unexpected error occurred.",
  });
}

