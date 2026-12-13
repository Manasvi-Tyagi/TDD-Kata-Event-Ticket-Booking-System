import type { RequestHandler, Response } from "express";
import { JsonWebTokenError, verify } from "jsonwebtoken";
import { getPrismaClient } from "../database/prisma";
import type { User } from "../generated/prisma/client";
import { getJwtSecret, jwtAlgorithm } from "./jwt";

export type AuthenticatedUser = Pick<User, "id" | "role">;

declare global {
    namespace Express {
        interface Request {
            user?: AuthenticatedUser;
        }

        interface Locals {
            user?: AuthenticatedUser;
        }
    }
}

const bearerPattern = /^Bearer +([^,\s]+)$/i;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function verifiedSubject(token: string): string | undefined {
    try {
        const claims = verify(token, getJwtSecret(), { algorithms: [jwtAlgorithm] });
        if (typeof claims !== "string" && Number.isFinite(claims.exp) &&
            typeof claims.sub === "string" && uuidPattern.test(claims.sub)) {
            return claims.sub;
        }
    } catch (error) {
        if (!(error instanceof JsonWebTokenError)) {
            throw error;
        }
    }
}

function rejectAuthentication(res: Response): void {
    res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Authentication required" });
}

export const requireAuth: RequestHandler = async (req, res, next) => {
    const authorization = req.headersDistinct.authorization;
    const token = authorization?.length === 1 ? bearerPattern.exec(authorization[0])?.[1] : undefined;

    try {
        const userId = token && verifiedSubject(token);
        const user = userId ? await getPrismaClient().user.findUnique({
            where: { id: userId },
            select: { id: true, role: true },
        }) : null;

        if (!user) {
            rejectAuthentication(res);
            return;
        }

        req.user = user;
        res.locals.user = user;
    } catch {
        res.status(500).json({ error: "Authentication failed" });
        return;
    }

    next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
    if (!req.user) {
        rejectAuthentication(res);
        return;
    }

    if (req.user.role !== "ADMIN") {
        res.status(403).json({ error: "Admin access required" });
        return;
    }

    next();
};
