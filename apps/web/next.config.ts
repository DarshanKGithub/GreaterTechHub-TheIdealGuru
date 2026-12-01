import type { NextConfig } from "next";
import { apiRewrite } from "./src/lib/api-rewrite";

const config: NextConfig = {
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
  async rewrites() {
    return [apiRewrite(process.env.API_INTERNAL_URL)];
  },
};

export default config;
