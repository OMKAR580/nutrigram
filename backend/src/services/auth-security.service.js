import { User } from "../models/User.js";
import { verifyTotpCode } from "./totp.service.js";
import { AppError } from "../utils/appError.js";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

/**
 * Check whether an account currently has an active lockout timestamp.
 */
export function isAccountLocked(user, now = new Date()) {
  const lockUntilRaw = user?.security?.lockUntil;
  if (!lockUntilRaw) {
    return { locked: false, lockUntil: null };
  }

  const lockUntil =
    lockUntilRaw instanceof Date ? lockUntilRaw : new Date(lockUntilRaw);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);

  if (Number.isNaN(lockUntil.getTime()) || lockUntil.getTime() <= nowMs) {
    return { locked: false, lockUntil: null };
  }

  return { locked: true, lockUntil };
}

/**
 * Atomically consume a matched TOTP time-step so a code can only be used once.
 * Accepts a step only if strictly greater than stored totp.lastUsedStep.
 */
export async function consumeTotpStep({
  userId,
  matchedStep,
  userModel = User,
} = {}) {
  if (!userId || !Number.isInteger(matchedStep)) {
    return { accepted: false, reason: "INVALID_STEP_INPUT" };
  }

  let updatedUser;
  try {
    updatedUser = await userModel.findOneAndUpdate(
      {
        _id: userId,
        $or: [
          { "totp.lastUsedStep": null },
          { "totp.lastUsedStep": { $exists: false } },
          { "totp.lastUsedStep": { $lt: matchedStep } },
        ],
      },
      {
        $set: { "totp.lastUsedStep": matchedStep },
      },
      {
        new: true,
        select: "_id",
      }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedUser) {
    return { accepted: false, reason: "REPLAY_OR_STALE_STEP" };
  }

  return { accepted: true, consumedStep: matchedStep };
}

/**
 * Verify a 6-digit TOTP code and atomically consume its matched step.
 * Fails closed on invalid codes, decryption errors, or replayed steps.
 */
export async function verifyAndConsumeTotp({
  userId,
  token,
  encryptedSecret,
  now = Date.now(),
  encryptionKey,
  userModel = User,
} = {}) {
  const verification = verifyTotpCode({
    token,
    encryptedSecret,
    now,
    encryptionKey,
  });

  if (!verification.valid) {
    return {
      valid: false,
      matchedStep: null,
      reason: verification.reason,
    };
  }

  const consumed = await consumeTotpStep({
    userId,
    matchedStep: verification.matchedStep,
    userModel,
  });

  if (!consumed.accepted) {
    return {
      valid: false,
      matchedStep: null,
      reason: "REPLAY_DETECTED",
    };
  }

  return {
    valid: true,
    matchedStep: verification.matchedStep,
    delta: verification.delta,
  };
}

/**
 * Atomically increment failedAttempts and apply a 15-minute lock at 5 failures,
 * resetting failedAttempts to 0 when the lock is applied.
 */
export async function recordFailedAuthAttempt({
  userId,
  now = new Date(),
  userModel = User,
} = {}) {
  if (!userId) {
    throw new AppError(400, "INVALID_USER", "User ID is required");
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const lockUntilDate = new Date(nowDate.getTime() + LOCKOUT_DURATION_MS);

  let updatedUser;
  try {
    updatedUser = await userModel.findOneAndUpdate(
      {
        _id: userId,
        $or: [
          { "security.lockUntil": null },
          { "security.lockUntil": { $exists: false } },
          { "security.lockUntil": { $lte: nowDate } },
        ],
      },
      [
        {
          $set: {
            "security.failedAttempts": {
              $let: {
                vars: {
                  nextAttempts: {
                    $add: [{ $ifNull: ["$security.failedAttempts", 0] }, 1],
                  },
                },
                in: {
                  $cond: [
                    { $gte: ["$$nextAttempts", MAX_FAILED_ATTEMPTS] },
                    0,
                    "$$nextAttempts",
                  ],
                },
              },
            },
            "security.lockUntil": {
              $let: {
                vars: {
                  nextAttempts: {
                    $add: [{ $ifNull: ["$security.failedAttempts", 0] }, 1],
                  },
                },
                in: {
                  $cond: [
                    { $gte: ["$$nextAttempts", MAX_FAILED_ATTEMPTS] },
                    lockUntilDate,
                    null,
                  ],
                },
              },
            },
          },
        },
      ],
      {
        new: true,
        select: "_id security",
      }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedUser) {
    return {
      locked: true,
      failedAttempts: 0,
      lockUntil: null,
      alreadyLocked: true,
    };
  }

  const lockStatus = isAccountLocked(updatedUser, nowDate);
  return {
    locked: lockStatus.locked,
    failedAttempts: updatedUser.security?.failedAttempts ?? 0,
    lockUntil: lockStatus.lockUntil,
    alreadyLocked: false,
  };
}

/**
 * Conditionally reset failedAttempts and clear an expired lock after successful
 * login. Refuses reset if an active lock (lockUntil > now) exists, preventing
 * concurrent login attempts from clearing a lock applied by another request.
 */
export async function resetAuthSecurityState({
  userId,
  now = new Date(),
  userModel = User,
} = {}) {
  if (!userId) {
    throw new AppError(400, "INVALID_USER", "User ID is required");
  }

  const nowDate = now instanceof Date ? now : new Date(now);

  let updatedUser;
  try {
    updatedUser = await userModel.findOneAndUpdate(
      {
        _id: userId,
        $or: [
          { "security.lockUntil": null },
          { "security.lockUntil": { $exists: false } },
          { "security.lockUntil": { $lte: nowDate } },
        ],
      },
      {
        $set: {
          "security.failedAttempts": 0,
          "security.lockUntil": null,
        },
      },
      {
        new: true,
        select: "_id security",
      }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedUser) {
    return { reset: false, reason: "ACCOUNT_LOCKED" };
  }

  return { reset: true, user: updatedUser };
}

