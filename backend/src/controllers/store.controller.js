import {
  getPublicStoreSettings,
  replaceStoreLogo,
  removeStoreLogo,
} from "../services/store.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

/**
 * Create public and admin store controllers with injectable services for testing.
 */
export function createStoreController({
  getPublicSettings = getPublicStoreSettings,
  replaceLogo = replaceStoreLogo,
  removeLogo = removeStoreLogo,
} = {}) {
  return {
    async getPublic(_req, res, next) {
      try {
        const settings = await getPublicSettings();
        return sendSuccess(res, settings, 200);
      } catch (err) {
        return next(err);
      }
    },

    async uploadLogo(req, res, next) {
      try {
        const settings = await replaceLogo(
          req.file.buffer,
          req.validatedImage?.mimeType || req.file.mimetype
        );
        return sendSuccess(res, settings, 200);
      } catch (err) {
        return next(err);
      }
    },

    async deleteLogo(_req, res, next) {
      try {
        const settings = await removeLogo();
        return sendSuccess(res, settings, 200);
      } catch (err) {
        return next(err);
      }
    },
  };
}
