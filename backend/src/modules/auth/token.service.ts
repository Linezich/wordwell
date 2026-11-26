import crypto from "crypto";

import { Temporal } from "@js-temporal/polyfill";

export function generateRefreshToken() {

    return crypto
        .randomBytes(64)
        .toString("hex");

}



export function hashToken(
    token: string
) {

    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");

}


export function getRefreshTokenExpiration() {

    return Temporal.Instant.fromEpochMilliseconds(
        Date.now() + 30 * 24 * 60 * 60 * 1000
    );

}
