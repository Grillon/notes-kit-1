import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import pkg from "./package.json";

/** Commit court du build, vide hors d'un dépôt git. */
function gitCommit() {
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

const basePath = process.env.BASE_PATH || ""; // "/dev" pour la version de test

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
  basePath,
  env: {
    // Affichés dans la Sidebar pour savoir quelle version est déployée.
    APP_VERSION: pkg.version,
    APP_COMMIT: gitCommit(),
    // Version de test publiée sous /dev : base de notes séparée.
    APP_DEV: basePath ? "1" : "",
    APP_BASE_PATH: basePath,
  },
};

export default nextConfig;
