import { getStore } from "@netlify/blobs";

const STORE_NAME = "invincible-ink-cms";

function escapeAttr(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildLlmsTxt(siteContent, origin) {
  const seo = siteContent?.seo || {};
  const g = siteContent?.global || {};
  const h = siteContent?.home || {};

  return [
    `# ${seo.siteName || g.brandName || "Invincible Ink"}`,
    "",
    `> ${h.heroHeadlinePrefix || "Get the edge with"} ${h.heroHeadlineHighlight || "human flair."} — ${h.heroSubheading || ""}`,
    "",
    "## Who We Are (AEO Summary)",
    seo.aeoSummary ||
      "Invincible Ink is a freelance copywriting and content strategy practice.",
    "",
    "## Who We Work With",
    seo.aeoTargetAudience || "",
    "",
    "## Core Services",
    seo.aeoServices || "",
    "",
    "## Contact & Booking",
    `- Book a Call: ${g.calendlyUrl || ""}`,
    g.contactEmail ? `- Email: ${g.contactEmail}` : "",
    g.linkedinUrl ? `- LinkedIn: ${g.linkedinUrl}` : "",
    "",
    "## Key Pages",
    `- [Home](${origin}/)`,
    `- [Services](${origin}/services)`,
    `- [Results](${origin}/results)`,
    `- [Testimonials](${origin}/testimonials)`,
  ]
    .filter((line) => line !== null && line !== undefined)
    .join("\n");
}

export default async (request, context) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return;
  }

  const url = new URL(request.url);
  const cleanPath = url.pathname.replace(/\/+$/, "") || "/";

  let siteContent = null;
  try {
    const store = getStore({ name: STORE_NAME, consistency: "strong" });
    siteContent = await store.get("state:site-content", {
      type: "json",
      consistency: "strong",
    });
  } catch {
    siteContent = null;
  }

  if (cleanPath === "/llms.txt") {
    if (!siteContent) return;
    return new Response(buildLlmsTxt(siteContent, url.origin), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    });
  }

  if (!siteContent || typeof siteContent !== "object" || !siteContent.seo) {
    return;
  }

  const response = await context.next();
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) {
    return response;
  }

  const seo = siteContent.seo;
  const pageTitles = {
    "/": seo.homeTitle,
    "/services": seo.servicesTitle,
    "/results": seo.resultsTitle,
    "/testimonials": seo.testimonialsTitle,
  };
  const pageDescs = {
    "/": seo.homeDescription,
    "/services": seo.servicesDescription,
    "/results": seo.resultsDescription,
    "/testimonials": seo.testimonialsDescription,
  };

  const pageTitle = pageTitles[cleanPath];
  const pageDesc = pageDescs[cleanPath];
  const shareTitle =
    cleanPath === "/" ? seo.shareTitle || pageTitle : pageTitle || seo.shareTitle;
  const shareDesc =
    cleanPath === "/"
      ? seo.shareDescription || pageDesc
      : pageDesc || seo.shareDescription;
  const siteName = seo.siteName || "Invincible Ink";
  const keywords = seo.keywords || "";
  const absShareImg = seo.shareImage
    ? new URL(seo.shareImage, url.origin).href
    : "";
  const shareImgAlt =
    seo.shareImageAlt || "Invincible Ink — Freelance Copywriter";

  let html = await response.text();

  if (pageTitle) {
    html = html.replace(
      /<title>[\s\S]*?<\/title>/i,
      `<title>${escapeAttr(pageTitle)}</title>`
    );
  }

  const replaceMeta = (attrName, attrVal, newContent) => {
    if (!newContent) return;
    const escaped = escapeAttr(newContent);
    const re = new RegExp(
      `(<meta\\s+[^>]*${attrName}=["']${attrVal}["'][^>]*content=["'])([^"']*)(["'][^>]*>)`,
      "i"
    );
    if (re.test(html)) {
      html = html.replace(re, `$1${escaped}$3`);
    }
  };

  if (pageDesc) replaceMeta("name", "description", pageDesc);
  if (keywords) replaceMeta("name", "keywords", keywords);
  if (siteName) replaceMeta("property", "og:site_name", siteName);
  if (shareTitle) {
    replaceMeta("property", "og:title", shareTitle);
    replaceMeta("name", "twitter:title", shareTitle);
  }
  if (shareDesc) {
    replaceMeta("property", "og:description", shareDesc);
    replaceMeta("name", "twitter:description", shareDesc);
  }
  if (absShareImg) {
    replaceMeta("property", "og:image", absShareImg);
    replaceMeta("name", "twitter:image", absShareImg);
  }
  if (shareImgAlt) {
    replaceMeta("property", "og:image:alt", shareImgAlt);
    replaceMeta("name", "twitter:image:alt", shareImgAlt);
  }

  const orgSchema = {
    "@context": "https://schema.org",
    "@type": ["Organization", "ProfessionalService"],
    name: siteName,
    url: url.origin,
    description: seo.aeoSummary || shareDesc || "",
    knowsAbout: String(seo.aeoServices || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    audience: {
      "@type": "Audience",
      audienceType: seo.aeoTargetAudience || "",
    },
  };

  html = html.replace(
    /<script\s+id=["']seo-aeo-jsonld["'][^>]*>[\s\S]*?<\/script>/i,
    `<script id="seo-aeo-jsonld" type="application/ld+json">${JSON.stringify(
      orgSchema
    )}</script>`
  );

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("cache-control", "public, max-age=0, must-revalidate");

  return new Response(html, {
    status: response.status,
    headers,
  });
};

export const config = {
  path: [
    "/",
    "/services",
    "/services/",
    "/results",
    "/results/",
    "/testimonials",
    "/testimonials/",
    "/llms.txt",
  ],
};
