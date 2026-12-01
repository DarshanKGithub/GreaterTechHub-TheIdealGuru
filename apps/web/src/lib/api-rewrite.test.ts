import { describe, expect, it } from "vitest";
import { apiRewrite } from "./api-rewrite";

describe("API rewrite", () => {
  it("proxies local API requests to Express by default", () => {
    expect(apiRewrite()).toEqual({
      source: "/api/v1/:path*",
      destination: "http://localhost:4000/api/v1/:path*",
    });
  });

  it("accepts a deployment URL with a trailing slash", () => {
    expect(apiRewrite("https://api.example.com/api/v1/").destination)
      .toBe("https://api.example.com/api/v1/:path*");
  });

  it("rejects a URL containing credentials", () => {
    expect(() => apiRewrite("https://user:secret@api.example.com/api/v1")).toThrow(
      "API_INTERNAL_URL",
    );
  });
});
