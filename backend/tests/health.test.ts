import { describe, it, expect } from "@jest/globals";
import request from "supertest";
import app from "../src/app";

describe("Health check", () => {
    it("should return 200 when the server is healthy", async () => {
        const response = await request(app)
            .get("/api/health");

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: "ok"
        });
    });
});

describe("Unknown API routes", () => {
    it("returns a JSON 404", async () => {
        const response = await request(app).get("/api/does-not-exist");

        expect(response.status).toBe(404);
        expect(response.body).toEqual({ error: "Not found" });
    });
});
