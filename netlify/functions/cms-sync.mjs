import { getStore } from "@netlify/blobs";

const STORE_NAME = "invincible-ink-cms";

const DEFAULT_ANALYTICS = {
  ga4MeasurementId: "",
  pageviews: 0,
  pageCounts: {},
  ctaClicks: [],
};

function sanitizeFilename(rawName) {
  return decodeURIComponent(String(rawName || "upload.png"))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "") || "upload.png";
}

export default async (req, context) => {
  const url = new URL(req.url);
  const store = getStore({ name: STORE_NAME, consistency: "strong" });

  // 1. Serve uploaded photos & logos from Netlify Blobs at /uploads/:filename
  if (url.pathname.startsWith("/uploads/") && req.method === "GET") {
    const rawFilename =
      context?.params?.filename || url.pathname.replace(/^\/uploads\//, "");
    const safeName = sanitizeFilename(rawFilename);

    const entry = await store.getWithMetadata(`upload:${safeName}`, {
      type: "arrayBuffer",
      consistency: "strong",
    });

    if (entry === null || !entry.data) {
      return new Response("Image not found", { status: 404 });
    }

    const contentType =
      (entry.metadata && entry.metadata.contentType) || "image/png";

    return new Response(entry.data, {
      status: 200,
      headers: {
        "Content-Type": String(contentType),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  // 2. GET /__cms-sync — Return live CMS state to visitor browsers & Admin Studio
  if (req.method === "GET") {
    try {
      const [siteContent, adminAccounts, analytics] = await Promise.all([
        store.get("state:site-content", {
          type: "json",
          consistency: "strong",
        }),
        store.get("state:admin-accounts", {
          type: "json",
          consistency: "strong",
        }),
        store.get("state:analytics", {
          type: "json",
          consistency: "strong",
        }),
      ]);

      return Response.json(
        {
          ok: true,
          siteContent: siteContent && typeof siteContent === "object" ? siteContent : null,
          adminAccounts: Array.isArray(adminAccounts) ? adminAccounts : null,
          analytics: analytics || DEFAULT_ANALYTICS,
        },
        {
          headers: {
            "Cache-Control": "no-store, max-age=0",
          },
        }
      );
    } catch (err) {
      return Response.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Read error",
        },
        { status: 500 }
      );
    }
  }

  // 3. POST /__cms-sync — Persist CMS edits, logos, photos, admin accounts & analytics
  if (req.method === "POST") {
    try {
      const payload = await req.json();

      if (payload.action === "sync-site-content" && payload.content) {
        await store.setJSON("state:site-content", payload.content);
        return Response.json({ ok: true });
      }

      if (
        payload.action === "sync-admin-accounts" &&
        Array.isArray(payload.accounts)
      ) {
        const sanitized = payload.accounts.map((acc) => ({
          email: String(acc.email || "").trim().toLowerCase(),
          name: String(acc.name || "Admin").trim(),
          role: String(acc.role || "editor").trim(),
          passwordHash: String(acc.passwordHash || ""),
          salt: String(acc.salt || ""),
          verified: Boolean(acc.verified),
          updatedAt: String(acc.updatedAt || new Date().toISOString()),
        }));
        await store.setJSON("state:admin-accounts", sanitized);
        return Response.json({ ok: true, count: sanitized.length });
      }

      if (
        payload.action === "upload-image" &&
        payload.dataUrl &&
        payload.filename
      ) {
        const safeName = sanitizeFilename(payload.filename);
        const match = String(payload.dataUrl).match(
          /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/
        );
        if (!match) {
          return Response.json(
            { ok: false, error: "Invalid image data URL" },
            { status: 400 }
          );
        }

        const contentType = match[1];
        const binary = Buffer.from(match[2], "base64");
        const arrayBuf = binary.buffer.slice(
          binary.byteOffset,
          binary.byteOffset + binary.byteLength
        );

        await store.set(`upload:${safeName}`, arrayBuf, {
          metadata: { contentType, filename: safeName },
        });

        return Response.json({ ok: true, url: `/uploads/${safeName}` });
      }

      if (payload.action === "save-ga4-id") {
        const current =
          (await store.get("state:analytics", {
            type: "json",
            consistency: "strong",
          })) || { ...DEFAULT_ANALYTICS };
        current.ga4MeasurementId = String(payload.ga4MeasurementId || "")
          .trim()
          .toUpperCase();
        await store.setJSON("state:analytics", current);
        return Response.json({
          ok: true,
          ga4MeasurementId: current.ga4MeasurementId,
        });
      }

      if (payload.action === "record-analytics") {
        const current =
          (await store.get("state:analytics", {
            type: "json",
            consistency: "strong",
          })) || { ...DEFAULT_ANALYTICS };

        if (payload.eventType === "page_view") {
          const page = String(payload.page || "/").split("?")[0] || "/";
          current.pageviews = Number(current.pageviews || 0) + 1;
          current.pageCounts = current.pageCounts || {};
          current.pageCounts[page] = Number(current.pageCounts[page] || 0) + 1;
        } else if (payload.eventType === "book_a_call_click" && payload.event) {
          current.ctaClicks = Array.isArray(current.ctaClicks)
            ? current.ctaClicks
            : [];
          current.ctaClicks.unshift({
            page: String(payload.event.page || "/"),
            source: String(payload.event.source || "unknown"),
            destination: String(payload.event.destination || ""),
            timestamp: String(
              payload.event.timestamp || new Date().toISOString()
            ),
          });
          current.ctaClicks = current.ctaClicks.slice(0, 100);
        }

        await store.setJSON("state:analytics", current);
        return Response.json({ ok: true });
      }

      return Response.json(
        { ok: false, error: "Invalid action" },
        { status: 400 }
      );
    } catch (err) {
      return Response.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Sync error",
        },
        { status: 500 }
      );
    }
  }

  return Response.json(
    { ok: false, error: "Method not allowed" },
    { status: 405 }
  );
};

export const config = {
  path: ["/__cms-sync", "/uploads/:filename"],
  preferStatic: true,
};
