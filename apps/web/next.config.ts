import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep `next dev` from generating an AGENTS.md in the working tree.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
