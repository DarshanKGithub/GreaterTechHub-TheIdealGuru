export function apiRewrite(baseUrl = "http://localhost:4000/api/v1") {
  const url = new URL(baseUrl);
  if (!["http:", "https:"].includes(url.protocol) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("API_INTERNAL_URL must be an HTTP(S) base URL without credentials, query, or fragment.");
  }

  return {
    source: "/api/v1/:path*",
    destination: `${url.href.replace(/\/+$/, "")}/:path*`,
  };
}
