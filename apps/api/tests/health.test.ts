import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("API health checks", () => {
  it("reports liveness while the database is unavailable", async () => {
    await request(createApp(() => "unavailable"))
      .get("/api/v1/health/live")
      .expect(200, { data: { status: "live" }, meta: {} });
  });

  it.each(["connected", "disabled"] as const)(
    "reports readiness with the database %s",
    async (database) => {
      await request(createApp(() => database))
        .get("/api/v1/health/ready")
        .expect("Cache-Control", "no-store")
        .expect(200, { data: { status: "ready", database }, meta: {} });
    },
  );

  it("reports an unavailable database with a request ID", async () => {
    const response = await request(createApp(() => "unavailable"))
      .get("/api/v1/health/ready")
      .expect(503);

    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.error).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      requestId: response.headers["x-request-id"],
    });
  });
});
