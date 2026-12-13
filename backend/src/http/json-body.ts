import express, { type ErrorRequestHandler } from "express";

export const parseJson = express.json();

export function handleBodyError(action: string): ErrorRequestHandler {
    return (error: unknown, _req, res, _next) => {
        if (typeof error === "object" && error !== null && "status" in error &&
            typeof error.status === "number" && error.status >= 400 && error.status < 500) {
            res.status(error.status).json({ error: `Invalid ${action.toLowerCase()} request body` });
            return;
        }

        res.status(500).json({ error: `${action} failed` });
    };
}
