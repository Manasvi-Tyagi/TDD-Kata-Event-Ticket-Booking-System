import express from "express";
import { authRouter } from "./auth/auth-router";
import { eventsRouter } from "./events/events-router";

const app = express();

app.use("/api/auth", authRouter);
app.use("/api/events", eventsRouter);
app.use(express.json());

app.get("/api/health", (req, res) => {
    res.status(200).json({
        status: "ok"
    });
});

export default app;
