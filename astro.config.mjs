// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

function sanitizeFilename(rawName) {
  return (
    String(rawName || "upload.png")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "") || "upload.png"
  );
}

function cmsLocalDiskSyncPlugin() {
  return {
    name: "invincible-ink-cms-disk-sync",
    configureServer(server) {
      server.middlewares.use("/__cms-sync", (req, res) => {
        const rootDir = process.cwd();
        const dataDir = path.join(rootDir, "src", "data");
        const contentPath = path.join(dataDir, "site-content.json");
        const accountsPath = path.join(dataDir, "admin-accounts.json");

        if (req.method === "GET") {
          let siteContent = null;
          let adminAccounts = null;
          try {
            if (fs.existsSync(contentPath)) {
              siteContent = JSON.parse(fs.readFileSync(contentPath, "utf8"));
            }
            if (fs.existsSync(accountsPath)) {
              adminAccounts = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
            }
          } catch {
            // ignore read errors
          }

          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: true,
              siteContent,
              adminAccounts,
              analytics: {
                ga4MeasurementId: "",
                pageviews: 0,
                pageCounts: {},
                ctaClicks: [],
              },
            })
          );
          return;
        }

        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
          return;
        }

        let rawBody = "";
        req.on("data", (chunk) => {
          rawBody += chunk;
        });

        req.on("end", () => {
          try {
            const payload = JSON.parse(rawBody || "{}");

            if (payload.action === "sync-site-content" && payload.content) {
              fs.mkdirSync(dataDir, { recursive: true });
              fs.writeFileSync(
                contentPath,
                JSON.stringify(payload.content, null, 2) + "\n",
                "utf8"
              );
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true }));
              return;
            }

            if (
              payload.action === "sync-admin-accounts" &&
              Array.isArray(payload.accounts)
            ) {
              fs.mkdirSync(dataDir, { recursive: true });
              const sanitized = payload.accounts.map((acc) => ({
                email: String(acc.email || "").trim().toLowerCase(),
                name: String(acc.name || "Admin").trim(),
                role: String(acc.role || "editor").trim(),
                passwordHash: String(acc.passwordHash || ""),
                salt: String(acc.salt || ""),
                verified: Boolean(acc.verified),
                updatedAt: String(acc.updatedAt || new Date().toISOString()),
              }));
              fs.writeFileSync(
                accountsPath,
                JSON.stringify(sanitized, null, 2) + "\n",
                "utf8"
              );
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true, count: sanitized.length }));
              return;
            }

            if (
              payload.action === "upload-image" &&
              payload.dataUrl &&
              payload.filename
            ) {
              const uploadsDir = path.join(rootDir, "public", "uploads");
              fs.mkdirSync(uploadsDir, { recursive: true });
              const safeName = sanitizeFilename(payload.filename);
              const match = String(payload.dataUrl).match(
                /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/
              );
              if (!match) {
                res.statusCode = 400;
                res.end(
                  JSON.stringify({ ok: false, error: "Invalid image data" })
                );
                return;
              }
              const buffer = Buffer.from(match[1], "base64");
              const destPath = path.join(uploadsDir, safeName);
              fs.writeFileSync(destPath, buffer);
              res.setHeader("Content-Type", "application/json");
              res.end(
                JSON.stringify({ ok: true, url: `/uploads/${safeName}` })
              );
              return;
            }

            if (
              payload.action === "record-analytics" ||
              payload.action === "save-ga4-id"
            ) {
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: true }));
              return;
            }

            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: "Invalid action" }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : "Sync error",
              })
            );
          }
        });
      });
    },
  };
}

// https://astro.build/config
export default defineConfig({
  integrations: [react()],

  vite: {
    plugins: [tailwindcss(), cmsLocalDiskSyncPlugin()],
  },
});
