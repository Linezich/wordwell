import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";


function loadJwtSecret(): string {
    const value = process.env.JWT_SECRET?.trim();
    if (!value || value.length < 32) {
        throw new Error("JWT_SECRET must be configured with at least 32 characters");
    }
    if (value === "replace-with-a-random-secret-of-at-least-32-characters") {
        throw new Error("JWT_SECRET must be replaced with a real random secret");
    }
    return value;
}

const JWT_SECRET = loadJwtSecret();


function loadJwtExpiresIn(): SignOptions["expiresIn"] {
    const value = process.env.JWT_EXPIRES_IN ?? "30m";
    if (!/^\d+(s|m|h|d)$/.test(value)) {
        throw new Error('JWT_EXPIRES_IN must be a positive integer followed by s, m, h, or d (for example "30m")');
    }
    return value as SignOptions["expiresIn"];
}

const JWT_EXPIRES_IN = loadJwtExpiresIn();



export interface TokenPayload extends JwtPayload {

    id: string;

    email: string;

    sid: string;

}



export function generateToken(
    payload: {
        id: string;
        email: string;
    },
    sessionId: string,
) {

    return jwt.sign(
        { ...payload, sid: sessionId },
        JWT_SECRET,
        {
            expiresIn: JWT_EXPIRES_IN,
            algorithm: "HS256",
        }
    );

}



export function verifyToken(
    token: string
): TokenPayload {

    return jwt.verify(
        token,
        JWT_SECRET,
        { algorithms: ["HS256"] },
    ) as TokenPayload;

}
