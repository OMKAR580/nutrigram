import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { authenticator } from "otplib";
import {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_DURATION_MS,
  isAccountLocked,
  consumeTotpStep,
  verifyAndConsumeTotp,
  recordFailedAuthAttempt,
  resetAuthSecurityState,
} from "../src/services/auth-security.service.js";
import { encryptTotpSecret } from "../src/services/totp-encryption.service.js";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_SECRET = "JBSWY3DPEHPK3PXP";
const BASE_NOW_MS = 1_700_000_010_000;

/**
 * In-memory atomic UserModel simulator that mirrors Mongoose's
 * findOneAndUpdate filter conditions and atomic state transitions.
 */
function createMockUserModel(initialState = {}) {
  const state = {
    _id: initialState._id || "user-1",
    totp: {
      lastUsedStep: initialState.lastUsedStep ?? null,
    },
    security: {
      failedAttempts: initialState.failedAttempts ?? 0,
      lockUntil: initialState.lockUntil ?? null,
    },
  };

  return {
    state,
    async findOneAndUpdate(filter, update) {
      if (filter._id !== state._id) return null;

      // Replay-prevention atomic filter
      if (Array.isArray(filter.$or) && filter.$or.some((c) => "totp.lastUsedStep" in c)) {
        const ltCond = filter.$or.find((c) => c["totp.lastUsedStep"]?.$lt !== undefined);
        const requestedStep = ltCond["totp.lastUsedStep"].$lt;
        const current = state.totp.lastUsedStep;

        if (current !== null && current !== undefined && !(current < requestedStep)) {
          return null;
        }
        state.totp.lastUsedStep = update.$set["totp.lastUsedStep"];
        return { _id: state._id };
      }

      // Lockout atomic filter + aggregation pipeline update
      if (Array.isArray(filter.$or) && filter.$or.some((c) => "security.lockUntil" in c)) {
        const lteCond = filter.$or.find((c) => c["security.lockUntil"]?.$lte !== undefined);
        const nowDate = lteCond["security.lockUntil"].$lte;
        const currentLock = state.security.lockUntil;

        if (currentLock && currentLock.getTime() > nowDate.getTime()) {
          return null;
        }

        // Conditional reset ($set object)
        if (!Array.isArray(update) && update?.$set) {
          state.security.failedAttempts = update.$set["security.failedAttempts"];
          state.security.lockUntil = update.$set["security.lockUntil"];
          return {
            _id: state._id,
            security: { ...state.security },
          };
        }

        const nextAttempts = (state.security.failedAttempts || 0) + 1;
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          state.security.failedAttempts = 0;
          state.security.lockUntil = new Date(nowDate.getTime() + LOCKOUT_DURATION_MS);
        } else {
          state.security.failedAttempts = nextAttempts;
          state.security.lockUntil = null;
        }

        return {
          _id: state._id,
          security: { ...state.security },
        };
      }

      return null;
    },
    async findByIdAndUpdate(id, update) {
      if (id !== state._id) return null;
      if (update?.$set) {
        state.security.failedAttempts = update.$set["security.failedAttempts"];
        state.security.lockUntil = update.$set["security.lockUntil"];
      }
      return {
        _id: state._id,
        security: { ...state.security },
      };
    },
  };
}

describe("TOTP replay prevention", () => {
  const encryptedSecret = encryptTotpSecret(TEST_SECRET, { key: TEST_KEY });

  it("accepts first use of a valid step, rejects reuse and older steps, and accepts newer steps", async () => {
    const userModel = createMockUserModel();
    const tokenStep0 = authenticator.clone({ epoch: BASE_NOW_MS }).generate(TEST_SECRET);

    // First use succeeds
    const first = await verifyAndConsumeTotp({
      userId: "user-1",
      token: tokenStep0,
      encryptedSecret,
      now: BASE_NOW_MS,
      encryptionKey: TEST_KEY,
      userModel,
    });
    assert.equal(first.valid, true);
    assert.equal(userModel.state.totp.lastUsedStep, first.matchedStep);

    // Reuse of the exact same step is rejected even though clock is unchanged
    const replay = await verifyAndConsumeTotp({
      userId: "user-1",
      token: tokenStep0,
      encryptedSecret,
      now: BASE_NOW_MS,
      encryptionKey: TEST_KEY,
      userModel,
    });
    assert.equal(replay.valid, false);
    assert.equal(replay.reason, "REPLAY_DETECTED");

    // Older step (-1) is rejected
    const olderStep = await consumeTotpStep({
      userId: "user-1",
      matchedStep: first.matchedStep - 1,
      userModel,
    });
    assert.equal(olderStep.accepted, false);

    // Newer step (+1) succeeds
    const tokenNext = authenticator
      .clone({ epoch: BASE_NOW_MS + 30_000 })
      .generate(TEST_SECRET);
    const newer = await verifyAndConsumeTotp({
      userId: "user-1",
      token: tokenNext,
      encryptedSecret,
      now: BASE_NOW_MS + 30_000,
      encryptionKey: TEST_KEY,
      userModel,
    });
    assert.equal(newer.valid, true);
    assert.equal(newer.matchedStep, first.matchedStep + 1);
  });

  it("allows only one success when concurrent requests use the same TOTP step", async () => {
    const userModel = createMockUserModel();
    const token = authenticator.clone({ epoch: BASE_NOW_MS }).generate(TEST_SECRET);

    const results = await Promise.all([
      verifyAndConsumeTotp({
        userId: "user-1",
        token,
        encryptedSecret,
        now: BASE_NOW_MS,
        encryptionKey: TEST_KEY,
        userModel,
      }),
      verifyAndConsumeTotp({
        userId: "user-1",
        token,
        encryptedSecret,
        now: BASE_NOW_MS,
        encryptionKey: TEST_KEY,
        userModel,
      }),
      verifyAndConsumeTotp({
        userId: "user-1",
        token,
        encryptedSecret,
        now: BASE_NOW_MS,
        encryptionKey: TEST_KEY,
        userModel,
      }),
    ]);

    const successes = results.filter((r) => r.valid === true);
    const rejections = results.filter((r) => r.valid === false);

    assert.equal(successes.length, 1);
    assert.equal(rejections.length, 2);
    assert.ok(rejections.every((r) => r.reason === "REPLAY_DETECTED"));
  });

  it("fails safely when database update throws", async () => {
    const failingModel = {
      async findOneAndUpdate() {
        throw new Error("Atlas connection dropped");
      },
    };

    await assert.rejects(
      () =>
        consumeTotpStep({
          userId: "user-1",
          matchedStep: 56666667,
          userModel: failingModel,
        }),
      (err) => err.statusCode === 503 && err.code === "DATABASE_UNAVAILABLE"
    );
  });
});

describe("Failed attempts & 15-minute account lockout", () => {
  it("increments first 4 attempts, locks for 15 minutes and resets counter on 5th failure", async () => {
    const userModel = createMockUserModel();
    const now = new Date(BASE_NOW_MS);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await recordFailedAuthAttempt({
        userId: "user-1",
        now,
        userModel,
      });
      assert.equal(res.locked, false);
      assert.equal(res.failedAttempts, attempt);
      assert.equal(res.lockUntil, null);
    }

    const fifth = await recordFailedAuthAttempt({
      userId: "user-1",
      now,
      userModel,
    });
    assert.equal(fifth.locked, true);
    assert.equal(fifth.failedAttempts, 0);
    assert.equal(
      fifth.lockUntil.getTime(),
      now.getTime() + LOCKOUT_DURATION_MS
    );
  });

  it("refuses attempts during active lock, allows after expiry, and resets on success", async () => {
    const lockUntil = new Date(BASE_NOW_MS + LOCKOUT_DURATION_MS);
    const userModel = createMockUserModel({ failedAttempts: 0, lockUntil });

    // During active lock: isAccountLocked is true (caller refuses even correct codes)
    const duringLock = isAccountLocked(userModel.state, new Date(BASE_NOW_MS + 60_000));
    assert.equal(duringLock.locked, true);

    const attemptWhileLocked = await recordFailedAuthAttempt({
      userId: "user-1",
      now: new Date(BASE_NOW_MS + 60_000),
      userModel,
    });
    assert.equal(attemptWhileLocked.locked, true);
    assert.equal(attemptWhileLocked.alreadyLocked, true);

    // After 15 minutes pass, lock is expired and attempts are permitted again
    const afterExpiryTime = new Date(BASE_NOW_MS + LOCKOUT_DURATION_MS + 1000);
    assert.equal(isAccountLocked(userModel.state, afterExpiryTime).locked, false);

    const postExpiryFailure = await recordFailedAuthAttempt({
      userId: "user-1",
      now: afterExpiryTime,
      userModel,
    });
    assert.equal(postExpiryFailure.locked, false);
    assert.equal(postExpiryFailure.failedAttempts, 1);

    // Successful authentication resets failedAttempts and clears lockUntil
    const resetRes = await resetAuthSecurityState({
      userId: "user-1",
      now: afterExpiryTime,
      userModel,
    });
    assert.equal(resetRes.reset, true);
    assert.equal(userModel.state.security.failedAttempts, 0);
    assert.equal(userModel.state.security.lockUntil, null);

    // Conditional reset refuses to clear an active lock
    const activeLockUser = createMockUserModel({
      failedAttempts: 0,
      lockUntil: new Date(BASE_NOW_MS + LOCKOUT_DURATION_MS),
    });
    const blockedReset = await resetAuthSecurityState({
      userId: "user-1",
      now: new Date(BASE_NOW_MS + 60_000),
      userModel: activeLockUser,
    });
    assert.equal(blockedReset.reset, false);
    assert.equal(blockedReset.reason, "ACCOUNT_LOCKED");
    assert.ok(activeLockUser.state.security.lockUntil !== null);
  });

  it("enforces the 5-attempt lockout threshold under concurrent failed attempts", async () => {
    const userModel = createMockUserModel();
    const now = new Date(BASE_NOW_MS);

    const results = await Promise.all(
      Array.from({ length: 7 }, () =>
        recordFailedAuthAttempt({ userId: "user-1", now, userModel })
      )
    );

    const lockedResults = results.filter((r) => r.locked === true);
    assert.ok(lockedResults.length >= 1);
    assert.equal(userModel.state.security.failedAttempts, 0);
    assert.equal(
      userModel.state.security.lockUntil.getTime(),
      now.getTime() + LOCKOUT_DURATION_MS
    );
  });
});

