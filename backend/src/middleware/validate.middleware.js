import { AppError } from "../utils/appError.js";

/**
 * Validate req.body, req.query, and req.params against Zod schemas.
 * Unknown fields are discarded by default (Zod strip behavior).
 */
export function validateRequest(schemas = {}) {
  const targets = ["body", "query", "params"];

  return async function requestValidationMiddleware(req, _res, next) {
    const validationDetails = [];

    for (const target of targets) {
      const schema = schemas[target];
      if (!schema) continue;

      const result = await schema.safeParseAsync(req[target]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          validationDetails.push({
            target,
            field: issue.path.join(".") || target,
            message: issue.message,
          });
        }
      } else {
        req[target] = result.data;
      }
    }

    if (validationDetails.length > 0) {
      return next(
        new AppError(
          400,
          "VALIDATION_ERROR",
          "Invalid request data",
          validationDetails
        )
      );
    }

    return next();
  };
}

