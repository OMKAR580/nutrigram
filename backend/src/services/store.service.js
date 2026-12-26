import {
  StoreSettings,
  STORE_SETTINGS_SINGLETON_KEY,
} from "../models/StoreSettings.js";
import {
  STORE_LOGO_FOLDER,
  uploadStoreLogo,
  deleteStoreLogo,
} from "./cloudinary.service.js";
import { AppError } from "../utils/appError.js";

const STORE_LOGO_PREFIX = `${STORE_LOGO_FOLDER}/`;

function isStoreLogoPublicId(publicId) {
  return (
    typeof publicId === "string" &&
    publicId.startsWith(STORE_LOGO_PREFIX) &&
    publicId.length > STORE_LOGO_PREFIX.length &&
    !publicId.includes("..")
  );
}

async function safeBestEffortLogoDelete(deleteLogoFn, publicId) {
  if (!isStoreLogoPublicId(publicId)) {
    return;
  }
  try {
    await deleteLogoFn(publicId);
  } catch {
    // Best-effort cleanup must never mask primary results or leak provider errors
  }
}

function serializePublicStoreSettings(doc) {
  if (!doc || !doc.logo?.url) {
    return { logo: null };
  }
  return {
    logo: {
      url: doc.logo.url,
    },
  };
}

/**
 * Retrieve public store settings (logo URL only; never exposes publicId).
 */
export async function getPublicStoreSettings({
  storeSettingsModel = StoreSettings,
} = {}) {
  let doc;
  try {
    doc = await storeSettingsModel.findOne({
      singletonKey: STORE_SETTINGS_SINGLETON_KEY,
    });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return serializePublicStoreSettings(doc);
}

/**
 * Upload and persist a new store logo in Cloudinary and MongoDB.
 * Compensates on DB failure by deleting the newly uploaded asset, and cleans up
 * any previous in-scope store logo only after DB persistence succeeds.
 */
export async function replaceStoreLogo(
  fileBuffer,
  mimeType,
  {
    storeSettingsModel = StoreSettings,
    uploadLogo = uploadStoreLogo,
    deleteLogo = deleteStoreLogo,
  } = {}
) {
  let existing;
  try {
    existing = await storeSettingsModel.findOne({
      singletonKey: STORE_SETTINGS_SINGLETON_KEY,
    });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  const previousPublicId = existing?.logo?.publicId || null;
  const uploadedLogo = await uploadLogo(fileBuffer, mimeType);

  let updatedDoc;
  try {
    updatedDoc = await storeSettingsModel.findOneAndUpdate(
      { singletonKey: STORE_SETTINGS_SINGLETON_KEY },
      {
        $set: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: uploadedLogo.url,
            publicId: uploadedLogo.publicId,
          },
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );
  } catch (err) {
    await safeBestEffortLogoDelete(deleteLogo, uploadedLogo.publicId);
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid store logo data");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (previousPublicId && previousPublicId !== uploadedLogo.publicId) {
    await safeBestEffortLogoDelete(deleteLogo, previousPublicId);
  }

  return serializePublicStoreSettings(updatedDoc);
}

/**
 * Remove the store logo reference from MongoDB first, then perform best-effort
 * Cloudinary deletion of the previous in-scope logo asset.
 */
export async function removeStoreLogo({
  storeSettingsModel = StoreSettings,
  deleteLogo = deleteStoreLogo,
} = {}) {
  let existing;
  try {
    existing = await storeSettingsModel.findOne({
      singletonKey: STORE_SETTINGS_SINGLETON_KEY,
    });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!existing || !existing.logo?.url) {
    return { logo: null };
  }

  const previousPublicId = existing.logo.publicId || null;

  try {
    await storeSettingsModel.findOneAndUpdate(
      { singletonKey: STORE_SETTINGS_SINGLETON_KEY },
      { $unset: { logo: 1 } },
      { new: true }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (previousPublicId) {
    await safeBestEffortLogoDelete(deleteLogo, previousPublicId);
  }

  return { logo: null };
}
