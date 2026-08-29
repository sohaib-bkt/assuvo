import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@assuvo/ui", "@assuvo/types", "@assuvo/validation"],
  async rewrites() {
    // Stored document URLs are driver-relative (/files/<key>); proxy them to
    // the API host so broker/client UIs can view uploaded documents.
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
    const host = api.replace(/\/api\/?$/, "");
    return [{ source: "/files/:path*", destination: `${host}/files/:path*` }];
  },
};

export default nextConfig;