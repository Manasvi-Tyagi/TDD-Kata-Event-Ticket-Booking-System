import express from "express";
import { authRouter } from "./auth/auth-router";
import { bookingsRouter } from "./bookings/bookings-router";
import { eventsRouter } from "./events/events-router";

const app = express();
app.disable("x-powered-by");

app.use("/api/auth", authRouter);
app.use("/api/events", eventsRouter);
app.use("/api/bookings", bookingsRouter);

app.get("/api/health", (req, res) => {
    res.status(200).json({
        status: "ok"
    });
});

app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
});

export default app;
