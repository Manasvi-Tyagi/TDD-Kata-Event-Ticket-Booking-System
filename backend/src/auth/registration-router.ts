import express, { Router, type ErrorRequestHandler, type RequestHandler } from "express";
import { Prisma } from "../generated/prisma/client";
import { parseRegistration, registerUser } from "./registration";

export const registrationRouter = Router();

const handleBodyError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (typeof error === "object" && error !== null && "status" in error &&
        typeof error.status === "number" && error.status >= 400 && error.status < 500) {
        res.status(error.status).json({ error: "Invalid registration request body" });
        return;
    }

    res.status(500).json({ error: "Registration failed" });
};

const handleRegistration: RequestHandler = async (req, res) => {
    const registration = parseRegistration(req.body);
    if (!registration) {
        res.status(400).json({ error: "Invalid registration details" });
        return;
    }

    try {
        const user = await registerUser(registration);
        res.status(201).json(user);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            res.status(409).json({ error: "Email is already registered" });
            return;
        }

        res.status(500).json({ error: "Registration failed" });
    }
};

registrationRouter.post("/register", express.json(), handleRegistration, handleBodyError);
