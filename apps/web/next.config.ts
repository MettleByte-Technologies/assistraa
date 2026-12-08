import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	transpilePackages: ["@assistra/icons", "@workspace/ui", "@workspace/shared"],
};

export default nextConfig;
