import { Router, type RequestHandler } from "express";
import { Prisma } from "../generated/prisma/client";
import { handleBodyError, parseJson } from "../http/json-body";
import { sendServerError } from "../http/server-error";
import { parseCredentials } from "./credentials";
import { login } from "./login";
import { parseRegistration, registerUser } from "./registration";

export const authRouter = Router();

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

        sendServerError(res, "Registration failed", error);
    }
};

const handleLogin: RequestHandler = async (req, res) => {
    const credentials = parseCredentials(req.body?.email, req.body?.password);
    if (!credentials) {
        res.status(400).json({ error: "Invalid login details" });
        return;
    }

    try {
        const token = await login(credentials);
        if (!token) {
            res.status(401).json({ error: "Invalid email or password" });
            return;
        }

        res.set("Cache-Control", "no-store").status(200).json({ token });
    } catch (error) {
        sendServerError(res, "Login failed", error);
    }
};

authRouter.post("/register", parseJson, handleRegistration, handleBodyError("Registration"));
authRouter.post("/login", parseJson, handleLogin, handleBodyError("Login"));
