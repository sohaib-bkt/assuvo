import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@assuvo/ui", "@assuvo/types", "@assuvo/validation"],
};

export default nextConfig;