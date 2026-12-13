import express from "express";
import { registrationRouter } from "./auth/registration-router";

const app = express();

app.use("/api/auth", registrationRouter);
app.use(express.json());

app.get("/api/health", (req, res) => {
    res.status(200).json({
        status: "ok"
    });
});

export default app;
