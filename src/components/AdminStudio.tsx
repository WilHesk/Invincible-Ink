import React, { useEffect, useState, useRef } from "react";
import { getResultTheme, getServiceTheme } from "../lib/cms";

interface AdminAccount {
  email: string;
  name: string;
  role?: string;
  passwordHash: string;
  salt: string;
  verified: boolean;
  updatedAt: string;
}

interface AnalyticsState {
  ga4MeasurementId: string;
  pageviews: number;
  pageCounts: Record<string, number>;
  ctaClicks: Array<{
    page: string;
    source: string;
    destination: string;
    timestamp: string;
  }>;
}

interface Props {
  initialSiteContent: any;
  initialAdminAccounts: AdminAccount[];
}

const AUTH_SESSION_KEY = "invincible_ink_studio_auth_v1";
const CONTENT_STORAGE_KEY = "invincible_ink_cms_site_content_v1";
const ACCOUNTS_STORAGE_KEY = "invincible_ink_admin_accounts_v1";
const PRIMARY_OWNER_EMAIL = "wilhesk@gmail.com";

type StudioTab =
  | "pages"
  | "brands"
  | "services"
  | "results"
  | "testimonials"
  | "settings";

type PageSection =
  | "home"
  | "servicesPage"
  | "resultsPage"
  | "testimonialsPage"
  | "global"
  | "seo";

type LogoCleanMode = "original" | "dark-bg" | "light-bg";

const THEME_OPTIONS = [
  { value: "indigo", label: "Indigo" },
  { value: "blue", label: "Blue" },
  { value: "emerald", label: "Emerald" },
  { value: "violet", label: "Violet" },
  { value: "rose", label: "Rose" },
  { value: "amber", label: "Amber" },
  { value: "slate", label: "Slate" },
];

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSaltHex(byteLen = 16): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

async function hashPasswordWithSalt(
  password: string,
  salt: string
): Promise<string> {
  return sha256Hex(`${salt}:${password}:invincible-ink-studio-v1`);
}

function slugifyId(text: string, fallback: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || `${fallback}-${Date.now()}`;
}

function filenameToLabel(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/logo$/i, "")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || "New Brand";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = src;
  });
}

async function optimizePhotoFile(file: File): Promise<{
  dataUrl: string;
  filename: string;
}> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.type === "image/svg+xml" || file.type === "image/gif") {
    return { dataUrl: rawDataUrl, filename: `${Date.now()}-${file.name}` };
  }
  try {
    const img = await loadImageElement(rawDataUrl);
    const maxDim = 1800;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { dataUrl: rawDataUrl, filename: `${Date.now()}-${file.name}` };
    ctx.drawImage(img, 0, 0, width, height);
    const isPng = file.type === "image/png";
    const mime = isPng ? "image/png" : "image/jpeg";
    const ext = isPng ? ".png" : ".jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "");
    const outUrl = isPng
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.86);
    return { dataUrl: outUrl, filename: `${Date.now()}-${baseName}${ext}` };
  } catch {
    return { dataUrl: rawDataUrl, filename: `${Date.now()}-${file.name}` };
  }
}

async function processLogoFile(
  file: File,
  mode: LogoCleanMode
): Promise<{ dataUrl: string; filename: string }> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const baseName = file.name.replace(/\.[^.]+$/, "");

  if (mode === "original" || file.type === "image/svg+xml") {
    return {
      dataUrl: rawDataUrl,
      filename: `${Date.now()}-${file.name}`,
    };
  }

  const img = await loadImageElement(rawDataUrl);
  const maxWidth = 800;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxWidth) {
    const ratio = maxWidth / width;
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { dataUrl: rawDataUrl, filename: `${Date.now()}-${file.name}` };
  }

  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const origA = d[i + 3];
    if (origA === 0) continue;

    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

    if (mode === "dark-bg") {
      // Near-black background becomes transparent; lighter pixels become pure white
      if (brightness < 75) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = 0;
      } else {
        const opacity = Math.min(255, Math.round((brightness - 75) * 1.55));
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = Math.round((opacity * origA) / 255);
      }
    } else if (mode === "light-bg") {
      // Near-white background becomes transparent; darker logo marks become pure white
      if (brightness > 215) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = 0;
      } else {
        const opacity = Math.min(255, Math.round((215 - brightness) * 1.6));
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = Math.round((opacity * origA) / 255);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return {
    dataUrl: canvas.toDataURL("image/png"),
    filename: `${Date.now()}-${baseName}-white.png`,
  };
}

async function uploadMediaToServer(
  dataUrl: string,
  filename: string
): Promise<string> {
  try {
    const res = await fetch("/__cms-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upload-image",
        filename,
        dataUrl,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.ok && json.url) {
        return json.url;
      }
    }
  } catch {
    // fallback to dataUrl in offline preview
  }
  return dataUrl;
}

async function storeCredentialInGooglePasswordManager(
  email: string,
  password: string,
  name?: string
) {
  try {
    const win = window as any;
    if (win.PasswordCredential && navigator.credentials?.store) {
      const cred = new win.PasswordCredential({
        id: email.trim(),
        password,
        name: name || email.trim(),
      });
      await navigator.credentials.store(cred);
    }
  } catch {
    // Browser handles saving via form submit
  }
}

export default function AdminStudio({
  initialSiteContent,
  initialAdminAccounts,
}: Props) {
  // Content & Cloud State
  const [content, setContent] = useState<any>(() => deepClone(initialSiteContent));
  const [accounts, setAccounts] = useState<AdminAccount[]>(() =>
    deepClone(initialAdminAccounts)
  );
  const [analytics, setAnalytics] = useState<AnalyticsState>({
    ga4MeasurementId: "",
    pageviews: 0,
    pageCounts: {},
    ctaClicks: [],
  });
  const [ga4Input, setGa4Input] = useState("");

  // Auth State
  const [authUser, setAuthUser] = useState<{
    email: string;
    name: string;
  } | null>(null);
  const [authView, setAuthView] = useState<"signin" | "signup" | "forgot">(
    "signin"
  );
  const [emailInput, setEmailInput] = useState(PRIMARY_OWNER_EMAIL);
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [netlifyStatus, setNetlifyStatus] = useState("");
  const [showPatDrawer, setShowPatDrawer] = useState(false);
  const [patInput, setPatInput] = useState("");

  // Studio Navigation & Feedback State
  const [activeTab, setActiveTab] = useState<StudioTab>("pages");
  const [activePageSection, setActivePageSection] =
    useState<PageSection>("home");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("Loaded live site content");
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Logo uploader mode
  const [logoCleanMode, setLogoCleanMode] = useState<LogoCleanMode>("dark-bg");

  // New Admin Invite Form
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [adminAccountMsg, setAdminAccountMsg] = useState("");

  const importJsonRef = useRef<HTMLInputElement | null>(null);

  function showToast(msg: string) {
    setToast(msg);
  }

  function mergeAccounts(
    seeded: AdminAccount[],
    incoming: AdminAccount[] | null
  ): AdminAccount[] {
    const map = new Map<string, AdminAccount>();
    for (const acc of seeded) {
      if (acc?.email) map.set(acc.email.toLowerCase().trim(), acc);
    }
    if (Array.isArray(incoming)) {
      for (const acc of incoming) {
        if (acc?.email) {
          const key = acc.email.toLowerCase().trim();
          const existing = map.get(key);
          if (acc.passwordHash || !existing) {
            map.set(key, acc);
          }
        }
      }
    }
    return Array.from(map.values());
  }

  // Hydrate initial session, localStorage, Netlify Identity, and live cloud state
  useEffect(() => {
    try {
      const savedSession = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (savedSession) {
        const parsed = JSON.parse(savedSession);
        if (parsed?.email) setAuthUser(parsed);
      }
    } catch {
      // ignore
    }

    try {
      const cachedContent = localStorage.getItem(CONTENT_STORAGE_KEY);
      if (cachedContent) {
        const parsed = JSON.parse(cachedContent);
        if (parsed && typeof parsed === "object") {
          setContent((prev: any) => ({ ...prev, ...parsed }));
        }
      }
    } catch {
      // ignore
    }

    let mergedLocalAccounts = deepClone(initialAdminAccounts);
    try {
      const cachedAccounts = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
      if (cachedAccounts) {
        const parsed = JSON.parse(cachedAccounts);
        mergedLocalAccounts = mergeAccounts(initialAdminAccounts, parsed);
        setAccounts(mergedLocalAccounts);
      }
    } catch {
      // ignore
    }

    // Check if primary account has no password yet -> suggest signup view
    const ownerAcc = mergedLocalAccounts.find(
      (a) => a.email.toLowerCase() === PRIMARY_OWNER_EMAIL
    );
    if (ownerAcc && !ownerAcc.passwordHash) {
      setAuthView("signup");
    }

    // Fetch live cloud state from Netlify Blobs / local Vite disk sync
    fetch("/__cms-sync", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !data.ok) return;
        if (data.siteContent && typeof data.siteContent === "object") {
          setContent((prev: any) => ({ ...prev, ...data.siteContent }));
          localStorage.setItem(
            CONTENT_STORAGE_KEY,
            JSON.stringify(data.siteContent)
          );
        }
        if (Array.isArray(data.adminAccounts)) {
          const syncedAccounts = mergeAccounts(
            initialAdminAccounts,
            data.adminAccounts
          );
          setAccounts(syncedAccounts);
          localStorage.setItem(
            ACCOUNTS_STORAGE_KEY,
            JSON.stringify(syncedAccounts)
          );
          const syncedOwner = syncedAccounts.find(
            (a) => a.email.toLowerCase() === PRIMARY_OWNER_EMAIL
          );
          if (syncedOwner?.passwordHash) {
            setAuthView("signin");
          }
        }
        if (data.analytics) {
          setAnalytics(data.analytics);
          setGa4Input(data.analytics.ga4MeasurementId || "");
        }
      })
      .catch(() => {});

    // Wire Netlify Identity widget if present
    const ni = (window as any).netlifyIdentity;
    if (ni) {
      const handleUser = (user: any) => {
        if (user?.email) {
          const normalized = String(user.email).toLowerCase().trim();
          const name = user.user_metadata?.full_name || normalized;
          const session = { email: normalized, name };
          sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
          setAuthUser(session);
        }
      };
      ni.on("init", handleUser);
      ni.on("login", (user: any) => {
        ni.close();
        handleUser(user);
      });
      ni.on("logout", () => {
        sessionStorage.removeItem(AUTH_SESSION_KEY);
        setAuthUser(null);
      });
    }
  }, []);

  async function persistAccounts(nextAccounts: AdminAccount[]) {
    setAccounts(nextAccounts);
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(nextAccounts));
    try {
      await fetch("/__cms-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync-admin-accounts",
          accounts: nextAccounts,
        }),
      });
    } catch {
      // static fallback
    }
  }

  function completeSignIn(email: string, name: string) {
    const session = {
      email: email.toLowerCase().trim(),
      name: name || email,
    };
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    setAuthUser(session);
    setPasswordInput("");
    setAuthError("");
  }

  function findAccount(email: string): AdminAccount | undefined {
    const norm = email.toLowerCase().trim();
    return accounts.find((a) => a.email.toLowerCase().trim() === norm);
  }

  async function handleNetlifyLoginClick() {
    setNetlifyStatus("Checking Netlify Identity connection…");
    let identityEnabled = false;
    try {
      const res = await fetch("/.netlify/identity/settings");
      identityEnabled = res.ok;
    } catch {
      identityEnabled = false;
    }

    if (identityEnabled && (window as any).netlifyIdentity) {
      setNetlifyStatus("Opening Netlify Identity sign-in…");
      (window as any).netlifyIdentity.open("login");
      return;
    }

    setShowPatDrawer(true);
    setNetlifyStatus(
      "Connect your Netlify account below (or enable Identity in your Netlify site dashboard)."
    );
  }

  async function handleNetlifyPatSubmit(e: React.FormEvent) {
    e.preventDefault();
    const token = patInput.trim();
    if (!token) return;
    setNetlifyStatus("Verifying your Netlify account with api.netlify.com…");
    try {
      const res = await fetch("https://api.netlify.com/api/v1/user", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setNetlifyStatus(
          "Netlify token was not recognized. Check your Personal Access Token from app.netlify.com."
        );
        return;
      }
      const netlifyUser = await res.json();
      const userEmail = String(netlifyUser.email || "").toLowerCase().trim();
      const userSlug = String(netlifyUser.slug || "").toLowerCase().trim();
      const matchingAccount = findAccount(userEmail);

      if (
        !matchingAccount &&
        userEmail !== PRIMARY_OWNER_EMAIL &&
        !userSlug.includes("wilhesk")
      ) {
        setNetlifyStatus(
          `This Netlify account (${userEmail}) is not in the authorized admin list.`
        );
        return;
      }

      const displayName =
        netlifyUser.full_name || matchingAccount?.name || "Admin";
      await storeCredentialInGooglePasswordManager(
        userEmail || PRIMARY_OWNER_EMAIL,
        token,
        displayName
      );
      completeSignIn(userEmail || PRIMARY_OWNER_EMAIL, displayName);
    } catch {
      setNetlifyStatus(
        "Could not reach api.netlify.com. Please check your connection or sign in with password below."
      );
    }
  }

  async function handleEmailPasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    const email = emailInput.toLowerCase().trim();
    const acc = findAccount(email);

    if (!acc) {
      setAuthError(
        `Studio access is restricted to authorized accounts. Ask the site owner (${PRIMARY_OWNER_EMAIL}) to add your email.`
      );
      return;
    }

    // First-time password creation for an invited/seeded account
    if (!acc.passwordHash) {
      if (passwordInput.length < 12) {
        setAuthError(
          "First-time login: please choose a strong password of at least 12 characters."
        );
        return;
      }
      const salt = generateSaltHex(16);
      const passwordHash = await hashPasswordWithSalt(passwordInput, salt);
      const updated = accounts.map((a) =>
        a.email.toLowerCase() === email
          ? {
              ...a,
              passwordHash,
              salt,
              verified: true,
              updatedAt: new Date().toISOString(),
            }
          : a
      );
      await persistAccounts(updated);
      await storeCredentialInGooglePasswordManager(
        email,
        passwordInput,
        acc.name
      );
      completeSignIn(email, acc.name);
      return;
    }

    const candidateHash = await hashPasswordWithSalt(passwordInput, acc.salt);
    if (candidateHash !== acc.passwordHash) {
      setAuthError(
        "Incorrect password. Click 'Reset / Choose new password' or 'Log in with Netlify' above."
      );
      return;
    }

    await storeCredentialInGooglePasswordManager(email, passwordInput, acc.name);
    completeSignIn(email, acc.name);
  }

  async function handleSetOrResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    const email = emailInput.toLowerCase().trim();
    const acc = findAccount(email);

    if (!acc) {
      setAuthError(
        `Email "${email}" is not an authorized admin account.`
      );
      return;
    }

    if (passwordInput.length < 12) {
      setAuthError(
        "Please choose a strong password of at least 12 characters (or let Google Password Manager suggest one)."
      );
      return;
    }

    const salt = generateSaltHex(16);
    const passwordHash = await hashPasswordWithSalt(passwordInput, salt);
    const updated = accounts.map((a) =>
      a.email.toLowerCase() === email
        ? {
            ...a,
            passwordHash,
            salt,
            verified: true,
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    await persistAccounts(updated);
    await storeCredentialInGooglePasswordManager(email, passwordInput, acc.name);
    completeSignIn(email, acc.name);
  }

  function handleLogout() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    if ((window as any).netlifyIdentity?.currentUser()) {
      (window as any).netlifyIdentity.logout();
    }
    setAuthUser(null);
    setAuthView("signin");
    setPasswordInput("");
  }

  // =========================================================================
  // CONTENT UPDATE & SAVE HELPERS
  // =========================================================================
  function updateNested(section: string, field: string, value: any) {
    setContent((prev: any) => ({
      ...prev,
      [section]: {
        ...(prev[section] || {}),
        [field]: value,
      },
    }));
    setDirty(true);
  }

  function updateArrayItem(
    key: "brands" | "services" | "caseStudies" | "testimonials",
    index: number,
    patch: Record<string, any>
  ) {
    setContent((prev: any) => {
      const list = [...(prev[key] || [])];
      list[index] = { ...list[index], ...patch };
      return { ...prev, [key]: list };
    });
    setDirty(true);
  }

  function moveArrayItem(
    key: "brands" | "services" | "caseStudies" | "testimonials",
    index: number,
    direction: -1 | 1
  ) {
    setContent((prev: any) => {
      const list = [...(prev[key] || [])];
      const nextIdx = index + direction;
      if (nextIdx < 0 || nextIdx >= list.length) return prev;
      const [item] = list.splice(index, 1);
      list.splice(nextIdx, 0, item);
      return { ...prev, [key]: list };
    });
    setDirty(true);
  }

  function removeArrayItem(
    key: "brands" | "services" | "caseStudies" | "testimonials",
    index: number
  ) {
    setContent((prev: any) => {
      const list = [...(prev[key] || [])];
      list.splice(index, 1);
      return { ...prev, [key]: list };
    });
    setDirty(true);
  }

  async function saveAllChanges(overrideContent?: any) {
    const payloadContent = overrideContent || content;
    setSaving(true);
    showToast("Publishing changes live…");
    try {
      localStorage.setItem(CONTENT_STORAGE_KEY, JSON.stringify(payloadContent));
      const res = await fetch("/__cms-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync-site-content",
          content: payloadContent,
        }),
      });
      if (res.ok) {
        setDirty(false);
        showToast("Saved & published live!");
      } else {
        showToast("Saved locally (check Netlify Blobs connection).");
      }
    } catch {
      showToast("Saved locally in this browser.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePhotoUpload(
    uploadId: string,
    file: File,
    onDone: (url: string, altSuggestion: string) => void
  ) {
    setUploadingKey(uploadId);
    showToast(`Uploading ${file.name}…`);
    try {
      const { dataUrl, filename } = await optimizePhotoFile(file);
      const url = await uploadMediaToServer(dataUrl, filename);
      onDone(url, filenameToLabel(file.name));
      setDirty(true);
      showToast("Photo uploaded — click Save & Publish to make it live.");
    } catch {
      showToast("Could not upload photo. Please try a PNG, JPG, or WebP.");
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleNewLogosUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingKey("new-logos");
    showToast(
      `Processing ${files.length} logo${files.length > 1 ? "s" : ""}…`
    );
    try {
      const added: any[] = [];
      for (const file of Array.from(files)) {
        const { dataUrl, filename } = await processLogoFile(
          file,
          logoCleanMode
        );
        const url = await uploadMediaToServer(dataUrl, filename);
        const label = filenameToLabel(file.name);
        added.push({
          id: slugifyId(label, "brand"),
          name: label,
          src: url,
          scale: 1,
        });
      }
      setContent((prev: any) => ({
        ...prev,
        brands: [...(prev.brands || []), ...added],
      }));
      setDirty(true);
      showToast(
        `Added ${added.length} logo${added.length > 1 ? "s" : ""} — adjust scale if needed, then click Save & Publish!`
      );
    } catch {
      showToast("Error processing logo upload.");
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleReplaceLogo(index: number, file: File) {
    setUploadingKey(`logo-${index}`);
    showToast(`Processing ${file.name}…`);
    try {
      const { dataUrl, filename } = await processLogoFile(file, logoCleanMode);
      const url = await uploadMediaToServer(dataUrl, filename);
      updateArrayItem("brands", index, { src: url });
      showToast("Logo updated — click Save & Publish to make it live.");
    } catch {
      showToast("Error updating logo.");
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSaveGa4(e: React.FormEvent) {
    e.preventDefault();
    const cleanId = ga4Input.trim().toUpperCase();
    try {
      await fetch("/__cms-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-ga4-id",
          ga4MeasurementId: cleanId,
        }),
      });
      setAnalytics((prev) => ({ ...prev, ga4MeasurementId: cleanId }));
      showToast(cleanId ? `Saved GA4 ID (${cleanId})` : "Cleared GA4 ID");
    } catch {
      showToast("Could not save GA4 ID");
    }
  }

  async function handleAddAdminAccount(e: React.FormEvent) {
    e.preventDefault();
    setAdminAccountMsg("");
    const email = newAdminEmail.toLowerCase().trim();
    const name = newAdminName.trim() || email;
    if (!email || !email.includes("@")) {
      setAdminAccountMsg("Please enter a valid email address.");
      return;
    }
    if (findAccount(email)) {
      setAdminAccountMsg("That email already has admin access.");
      return;
    }
    const next: AdminAccount[] = [
      ...accounts,
      {
        email,
        name,
        role: "editor",
        passwordHash: "",
        salt: "",
        verified: true,
        updatedAt: new Date().toISOString(),
      },
    ];
    await persistAccounts(next);
    setNewAdminName("");
    setNewAdminEmail("");
    setAdminAccountMsg(
      `Added ${name} (${email}). They can now visit /admin, enter their email, and choose a strong password in Google Password Manager.`
    );
  }

  async function handleRemoveAdminAccount(email: string) {
    if (email.toLowerCase() === PRIMARY_OWNER_EMAIL) return;
    if (!window.confirm(`Remove admin access for ${email}?`)) return;
    const next = accounts.filter(
      (a) => a.email.toLowerCase() !== email.toLowerCase()
    );
    await persistAccounts(next);
    setAdminAccountMsg(`Removed ${email}.`);
  }

  function handleDownloadBackup() {
    const blob = new Blob([JSON.stringify(content, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `invincible-ink-content-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || !parsed.home) {
        showToast("Invalid backup JSON file.");
        return;
      }
      setContent(parsed);
      setDirty(true);
      showToast("Backup loaded — click Save & Publish to apply it live.");
    } catch {
      showToast("Could not parse JSON backup.");
    } finally {
      e.target.value = "";
    }
  }

  async function handleResetToDefaults() {
    if (
      !window.confirm(
        "Reset all copy, logos, services, case studies, and testimonials back to the default build content?"
      )
    ) {
      return;
    }
    const fresh = deepClone(initialSiteContent);
    setContent(fresh);
    await saveAllChanges(fresh);
  }

  // =========================================================================
  // REUSABLE PHOTO UPLOADER COMPONENT
  // =========================================================================
  function renderPhotoUploader(opts: {
    id: string;
    label: string;
    hint?: string;
    src: string;
    alt: string;
    onSrcChange: (url: string) => void;
    onAltChange: (alt: string) => void;
  }) {
    const isBusy = uploadingKey === opts.id;
    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-900">{opts.label}</p>
            {opts.hint && (
              <p className="text-xs text-slate-500">{opts.hint}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition-colors">
              <span>{isBusy ? "Uploading…" : opts.src ? "Replace photo" : "Upload photo"}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={isBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    handlePhotoUpload(opts.id, f, (url, altSuggestion) => {
                      opts.onSrcChange(url);
                      if (!opts.alt) opts.onAltChange(altSuggestion);
                    });
                  }
                  e.target.value = "";
                }}
              />
            </label>
            {opts.src && (
              <button
                type="button"
                onClick={() => {
                  opts.onSrcChange("");
                  setDirty(true);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        {opts.src && (
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <img
              src={opts.src}
              alt={opts.alt || opts.label}
              className="w-32 h-24 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
            />
            <div className="flex-1 w-full space-y-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Image URL
                </label>
                <input
                  type="text"
                  value={opts.src}
                  onChange={(e) => opts.onSrcChange(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Alt text (accessibility &amp; SEO)
                </label>
                <input
                  type="text"
                  value={opts.alt}
                  onChange={(e) => opts.onAltChange(e.target.value)}
                  placeholder="Describe this photo"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER: HEADER BANNER
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Studio Dark Top Banner */}
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-indigo-400 uppercase tracking-widest mb-2">
              Invincible Ink · Site Editor
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Admin Studio
            </h1>
            <p className="text-slate-300 text-sm sm:text-base mt-1">
              Edit all copy, upload photos, manage the brand logo carousel, services, case studies, and testimonials.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
            <a href="/" className="text-slate-300 hover:text-white transition-colors">
              Home ↗
            </a>
            <a href="/services" className="text-slate-300 hover:text-white transition-colors">
              Services ↗
            </a>
            <a href="/results" className="text-slate-300 hover:text-white transition-colors">
              Results ↗
            </a>
            <a href="/testimonials" className="text-slate-300 hover:text-white transition-colors">
              Testimonials ↗
            </a>
            {authUser && (
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/30 text-xs font-semibold cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* ===============================================================
            1. AUTHENTICATION GATE (NETLIFY + GOOGLE PASSWORD MANAGER)
            =============================================================== */}
        {!authUser ? (
          <div className="max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-9 space-y-6">
            {/* Sign in with Netlify Banner */}
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Sign in with Netlify
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Linked to owner <strong className="text-slate-800">{PRIMARY_OWNER_EMAIL}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleNetlifyLoginClick}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  <span>Log in with Netlify</span>
                  <span aria-hidden="true">&rarr;</span>
                </button>
              </div>

              {netlifyStatus && (
                <p role="status" className="text-xs font-semibold text-indigo-700">
                  {netlifyStatus}
                </p>
              )}

              {showPatDrawer && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>Two ways to link Netlify:</strong>
                    <br />
                    1. <strong>Direct Netlify Token (instant):</strong> Open{" "}
                    <a
                      href="https://app.netlify.com/user/applications#personal-access-tokens"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 underline font-semibold"
                    >
                      Netlify Personal Access Tokens ↗
                    </a>
                    , generate a token, and paste it below to verify directly with{" "}
                    <code className="px-1 bg-white rounded">api.netlify.com</code>.
                    <br />
                    2. <strong>Netlify Identity:</strong> Enable Identity in your Netlify Site Configuration to use the popup login.
                  </p>
                  <form onSubmit={handleNetlifyPatSubmit} className="space-y-2.5">
                    <label
                      htmlFor="netlify-pat-input"
                      className="block text-xs font-bold text-slate-800"
                    >
                      Netlify Personal Access Token
                    </label>
                    <input
                      id="netlify-pat-input"
                      type="password"
                      required
                      value={patInput}
                      onChange={(e) => setPatInput(e.target.value)}
                      placeholder="nfp_••••••••••••••••••••••••"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Verify Netlify account &amp; enter Studio
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Email + Google Password Manager Auth Views */}
            {authView === "signin" && (
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 mb-1">
                  Or sign in with Google Password Manager
                </h3>
                <p className="text-sm text-slate-500 mb-5">
                  Sign in with your authorized admin email and password.
                </p>

                <form
                  method="POST"
                  action="/admin"
                  onSubmit={handleEmailPasswordSignIn}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="admin-email"
                      className="block text-sm font-bold text-slate-800 mb-1"
                    >
                      Admin email address
                    </label>
                    <input
                      id="admin-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder={PRIMARY_OWNER_EMAIL}
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="current-password"
                        className="block text-sm font-bold text-slate-800"
                      >
                        Password
                      </label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="text-xs font-semibold text-slate-600 hover:text-indigo-600 cursor-pointer"
                        >
                          {showPassword ? "Hide" : "Show"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthError("");
                            setAuthView("forgot");
                          }}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                        >
                          Reset / Choose new password
                        </button>
                      </div>
                    </div>
                    <input
                      id="current-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                    />
                  </div>

                  {authError && (
                    <p role="alert" className="text-sm font-semibold text-rose-600">
                      {authError}
                    </p>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm cursor-pointer"
                    >
                      Sign in to Studio &rarr;
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError("");
                        setAuthView("signup");
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-indigo-600 cursor-pointer"
                    >
                      First-time setup? Choose strong password
                    </button>
                  </div>
                </form>
              </div>
            )}

            {(authView === "signup" || authView === "forgot") && (
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 mb-1">
                  {authView === "signup"
                    ? "Choose strong password"
                    : "Reset / update strong password"}
                </h3>
                <p className="text-sm text-slate-500 mb-5">
                  Click inside the password field so Google Password Manager can suggest and save a strong password (12+ characters).
                </p>

                <form
                  method="POST"
                  action="/admin"
                  onSubmit={handleSetOrResetPassword}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-sm font-bold text-slate-800 mb-1"
                    >
                      Authorized admin email
                    </label>
                    <input
                      id="setup-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="new-password"
                        className="block text-sm font-bold text-slate-800"
                      >
                        New strong password (min 12 chars)
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="text-xs font-semibold text-slate-600 hover:text-indigo-600 cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    <input
                      id="new-password"
                      name="new-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={12}
                      autoComplete="new-password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Click for Google strong password suggestion"
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                    />
                  </div>

                  {authError && (
                    <p role="alert" className="text-sm font-semibold text-rose-600">
                      {authError}
                    </p>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm cursor-pointer"
                    >
                      Save strong password &amp; enter Studio &rarr;
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError("");
                        setAuthView("signin");
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-indigo-600 cursor-pointer"
                    >
                      Back to sign in
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        ) : (
          /* ===============================================================
             2. AUTHENTICATED STUDIO WORKSPACE
             =============================================================== */
          <div className="pb-24 lg:pb-8">
            {/* Sticky Top Tab & Save Bar */}
            <div className="lg:sticky lg:top-4 z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-sm px-4 py-3.5 mb-8 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label="Admin Studio sections"
              >
                {(
                  [
                    ["pages", "1. Copy, Photos & SEO"],
                    ["brands", `2. Moving Logos Carousel (${(content.brands || []).length})`],
                    ["services", `3. Services (${(content.services || []).length})`],
                    ["results", `4. Results (${(content.caseStudies || []).length})`],
                    ["testimonials", `5. Testimonials (${(content.testimonials || []).length})`],
                    ["settings", "6. Analytics & Users"],
                  ] as [StudioTab, string][]
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tabKey}
                    onClick={() => setActiveTab(tabKey)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      activeTab === tabKey
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between xl:justify-end gap-3 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100">
                <div className="text-xs text-slate-500">
                  <span className="font-semibold text-indigo-700">{toast}</span>
                  {dirty && (
                    <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                      Unsaved edits
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveAllChanges()}
                  className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
                >
                  {saving ? "Publishing…" : "Save & Publish Live"}
                </button>
              </div>
            </div>

            {/* Mobile Fixed Bottom Save Bar */}
            <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-slate-900 text-white border-t border-indigo-500/40 px-4 py-3 flex items-center justify-between gap-3 shadow-2xl">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-300 truncate">
                  {dirty ? "Unsaved changes ready" : toast}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Signed in as {authUser.email}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveAllChanges()}
                className="px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {saving ? "Saving…" : "Save & Publish"}
              </button>
            </div>

            {/* ===========================================================
                TAB 1: WHOLE-SITE COPY, PHOTOS & SEO
                =========================================================== */}
            {activeTab === "pages" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Sidebar Page Selector */}
                <div className="lg:col-span-4 space-y-3">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Select Page or Section
                  </h2>
                  <div className="space-y-2">
                    {(
                      [
                        ["home", "Home Page (/)", "Hero, Photos, Carousel & Why Human"],
                        ["servicesPage", "Services Header (/services)", "Intro copy & bottom CTA"],
                        ["resultsPage", "Results Header (/results)", "Intro copy & bottom CTA"],
                        ["testimonialsPage", "Testimonials Header (/testimonials)", "Intro copy & bottom CTA"],
                        ["global", "Global, Nav & Footer", "Brand name, Calendly link, Nav"],
                        ["seo", "SEO, AEO & Link Sharing", "Google, AI & Social share card"],
                      ] as [PageSection, string, string][]
                    ).map(([secKey, title, subtitle]) => (
                      <button
                        key={secKey}
                        type="button"
                        onClick={() => setActivePageSection(secKey)}
                        className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          activePageSection === secKey
                            ? "border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-sm"
                            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
                        }`}
                      >
                        <div>
                          <div className="font-bold text-sm">{title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {subtitle}
                          </div>
                        </div>
                        <span className="text-indigo-500 font-bold">&rarr;</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("brands");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="w-full text-left p-4 rounded-xl border border-indigo-200 bg-slate-900 hover:bg-indigo-950 text-white transition-all cursor-pointer flex items-center justify-between gap-3 shadow-sm"
                    >
                      <div>
                        <div className="font-bold text-sm">
                          Moving Logos Carousel ({(content.brands || []).length})
                        </div>
                        <div className="text-xs text-indigo-200 mt-0.5">
                          Upload logos, auto-clean backgrounds &amp; resize
                        </div>
                      </div>
                      <span className="text-indigo-300 font-bold">&rarr;</span>
                    </button>
                  </div>
                </div>

                {/* Right Column Editor Form */}
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
                  {activePageSection === "home" && (
                    <>
                      <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-2xl font-extrabold text-slate-900">
                            Home Page (/)
                          </h3>
                          <p className="text-sm text-slate-500">
                            Edit hero copy, optional hero photo, the moving brand logos carousel, and the “Why Human?” section.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab("brands");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white font-bold text-xs transition-colors cursor-pointer"
                        >
                          Upload &amp; Manage Carousel Logos &rarr;
                        </button>
                      </div>

                      <div className="space-y-4">
                        <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                          Hero Section
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Eyebrow
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroEyebrow || ""}
                              onChange={(e) =>
                                updateNested("home", "heroEyebrow", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Brands Bar Heading
                            </label>
                            <input
                              type="text"
                              value={content.home?.brandsHeading || ""}
                              onChange={(e) =>
                                updateNested("home", "brandsHeading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Headline Line 1
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroHeadlinePrefix || ""}
                              onChange={(e) =>
                                updateNested(
                                  "home",
                                  "heroHeadlinePrefix",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Headline Highlighted Phrase (Gradient)
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroHeadlineHighlight || ""}
                              onChange={(e) =>
                                updateNested(
                                  "home",
                                  "heroHeadlineHighlight",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Hero Subheading
                          </label>
                          <textarea
                            rows={3}
                            value={content.home?.heroSubheading || ""}
                            onChange={(e) =>
                              updateNested("home", "heroSubheading", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Primary Button Label
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroPrimaryCtaLabel || ""}
                              onChange={(e) =>
                                updateNested(
                                  "home",
                                  "heroPrimaryCtaLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Secondary Button Label
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroSecondaryCtaLabel || ""}
                              onChange={(e) =>
                                updateNested(
                                  "home",
                                  "heroSecondaryCtaLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Secondary Button Link
                            </label>
                            <input
                              type="text"
                              value={content.home?.heroSecondaryCtaHref || ""}
                              onChange={(e) =>
                                updateNested(
                                  "home",
                                  "heroSecondaryCtaHref",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        {renderPhotoUploader({
                          id: "home-hero-photo",
                          label: "Optional Hero Photo",
                          hint: "Leave empty for the clean text hero, or upload a photo to showcase beneath the hero buttons.",
                          src: content.home?.heroImage || "",
                          alt: content.home?.heroImageAlt || "",
                          onSrcChange: (url) =>
                            updateNested("home", "heroImage", url),
                          onAltChange: (alt) =>
                            updateNested("home", "heroImageAlt", alt),
                        })}
                      </div>

                      {/* Inline Moving Brand Logos Carousel Quick Uploader */}
                      <div className="pt-6 border-t border-slate-100 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                              Moving Brand Logos Carousel ({(content.brands || []).length} Logos)
                            </h4>
                            <p className="text-xs text-slate-500 mt-1">
                              Upload new logos straight to the moving carousel below, or open the full manager to resize, reorder, or delete logos.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("brands");
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs cursor-pointer"
                          >
                            Resize, Reorder &amp; Delete All ({(content.brands || []).length}) &rarr;
                          </button>
                        </div>

                        <div className="rounded-xl overflow-hidden border border-slate-200">
                          <div className="bg-black py-5 px-4 overflow-x-auto">
                            <div className="flex items-center gap-10 min-w-max">
                              {(content.brands || []).map((logo: any, idx: number) => (
                                <div
                                  key={logo.id || idx}
                                  className="h-12 w-24 flex items-center justify-center shrink-0"
                                >
                                  <img
                                    src={logo.src}
                                    alt={logo.name}
                                    className="max-h-full max-w-full object-contain grayscale opacity-80"
                                    style={{ transform: `scale(${logo.scale ?? 1})` }}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <label
                                htmlFor="home-logo-clean-mode"
                                className="text-xs font-bold text-slate-700 shrink-0"
                              >
                                Background cleanup:
                              </label>
                              <select
                                id="home-logo-clean-mode"
                                value={logoCleanMode}
                                onChange={(e) =>
                                  setLogoCleanMode(e.target.value as LogoCleanMode)
                                }
                                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                              >
                                <option value="dark-bg">
                                  Auto-clean black/dark bg &rarr; white PNG
                                </option>
                                <option value="light-bg">
                                  Auto-clean white/light bg &rarr; white PNG
                                </option>
                                <option value="original">
                                  Keep original transparent PNG / SVG
                                </option>
                              </select>
                            </div>
                            <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-sm shrink-0">
                              <span>
                                {uploadingKey === "new-logos"
                                  ? "Uploading…"
                                  : "+ Upload Carousel Logo(s)"}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="sr-only"
                                disabled={uploadingKey === "new-logos"}
                                onChange={(e) => {
                                  handleNewLogosUpload(e.target.files);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="pt-6 border-t border-slate-100 space-y-4">
                        <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                          “Why Human?” Section
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Eyebrow
                            </label>
                            <input
                              type="text"
                              value={content.home?.whyEyebrow || ""}
                              onChange={(e) =>
                                updateNested("home", "whyEyebrow", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Heading
                            </label>
                            <input
                              type="text"
                              value={content.home?.whyHeading || ""}
                              onChange={(e) =>
                                updateNested("home", "whyHeading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Paragraph 1
                          </label>
                          <textarea
                            rows={2}
                            value={content.home?.whyParagraph1 || ""}
                            onChange={(e) =>
                              updateNested("home", "whyParagraph1", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Paragraph 2
                          </label>
                          <textarea
                            rows={2}
                            value={content.home?.whyParagraph2 || ""}
                            onChange={(e) =>
                              updateNested("home", "whyParagraph2", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Callout Quote Box
                          </label>
                          <textarea
                            rows={2}
                            value={content.home?.whyQuote || ""}
                            onChange={(e) =>
                              updateNested("home", "whyQuote", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        {renderPhotoUploader({
                          id: "home-why-photo",
                          label: "Optional Section Feature Photo",
                          hint: "Upload a portrait or editorial photo to appear inside the Why Human card.",
                          src: content.home?.whyImage || "",
                          alt: content.home?.whyImageAlt || "",
                          onSrcChange: (url) =>
                            updateNested("home", "whyImage", url),
                          onAltChange: (alt) =>
                            updateNested("home", "whyImageAlt", alt),
                        })}
                      </div>
                    </>
                  )}

                  {activePageSection === "servicesPage" && (
                    <>
                      <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-2xl font-extrabold text-slate-900">
                            Services Page Header &amp; CTA
                          </h3>
                          <p className="text-sm text-slate-500">
                            Edit intro copy and bottom banner. Edit individual service cards in Tab 3.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("services")}
                          className="px-3.5 py-2 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs cursor-pointer"
                        >
                          Edit Service Cards &rarr;
                        </button>
                      </div>
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Eyebrow
                            </label>
                            <input
                              type="text"
                              value={content.servicesPage?.eyebrow || ""}
                              onChange={(e) =>
                                updateNested("servicesPage", "eyebrow", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Page Heading
                            </label>
                            <input
                              type="text"
                              value={content.servicesPage?.heading || ""}
                              onChange={(e) =>
                                updateNested("servicesPage", "heading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Intro Paragraph 1
                          </label>
                          <textarea
                            rows={2}
                            value={content.servicesPage?.intro1 || ""}
                            onChange={(e) =>
                              updateNested("servicesPage", "intro1", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Intro Paragraph 2
                          </label>
                          <textarea
                            rows={2}
                            value={content.servicesPage?.intro2 || ""}
                            onChange={(e) =>
                              updateNested("servicesPage", "intro2", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div className="pt-4 border-t border-slate-100 space-y-4">
                          <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                            Bottom Call-to-Action Banner
                          </h4>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Heading
                            </label>
                            <input
                              type="text"
                              value={content.servicesPage?.ctaHeading || ""}
                              onChange={(e) =>
                                updateNested("servicesPage", "ctaHeading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Body
                            </label>
                            <textarea
                              rows={2}
                              value={content.servicesPage?.ctaBody || ""}
                              onChange={(e) =>
                                updateNested("servicesPage", "ctaBody", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Button Label
                            </label>
                            <input
                              type="text"
                              value={content.servicesPage?.ctaButtonLabel || ""}
                              onChange={(e) =>
                                updateNested(
                                  "servicesPage",
                                  "ctaButtonLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activePageSection === "resultsPage" && (
                    <>
                      <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-2xl font-extrabold text-slate-900">
                            Results Page Header &amp; CTA
                          </h3>
                          <p className="text-sm text-slate-500">
                            Edit page intro &amp; CTA. Manage individual case studies and photos in Tab 4.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("results")}
                          className="px-3.5 py-2 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs cursor-pointer"
                        >
                          Edit Case Studies &rarr;
                        </button>
                      </div>
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Eyebrow
                          </label>
                          <input
                            type="text"
                            value={content.resultsPage?.eyebrow || ""}
                            onChange={(e) =>
                              updateNested("resultsPage", "eyebrow", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Heading Prefix
                            </label>
                            <input
                              type="text"
                              value={content.resultsPage?.headingPrefix || ""}
                              onChange={(e) =>
                                updateNested(
                                  "resultsPage",
                                  "headingPrefix",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Highlighted Word (Indigo)
                            </label>
                            <input
                              type="text"
                              value={content.resultsPage?.headingHighlight || ""}
                              onChange={(e) =>
                                updateNested(
                                  "resultsPage",
                                  "headingHighlight",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Suffix (e.g. .)
                            </label>
                            <input
                              type="text"
                              value={content.resultsPage?.headingSuffix || ""}
                              onChange={(e) =>
                                updateNested(
                                  "resultsPage",
                                  "headingSuffix",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Intro Paragraph
                          </label>
                          <textarea
                            rows={2}
                            value={content.resultsPage?.intro || ""}
                            onChange={(e) =>
                              updateNested("resultsPage", "intro", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div className="pt-4 border-t border-slate-100 space-y-4">
                          <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                            Bottom Call-to-Action
                          </h4>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Heading
                            </label>
                            <input
                              type="text"
                              value={content.resultsPage?.ctaHeading || ""}
                              onChange={(e) =>
                                updateNested("resultsPage", "ctaHeading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Body
                            </label>
                            <textarea
                              rows={2}
                              value={content.resultsPage?.ctaBody || ""}
                              onChange={(e) =>
                                updateNested("resultsPage", "ctaBody", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Button Label
                            </label>
                            <input
                              type="text"
                              value={content.resultsPage?.ctaButtonLabel || ""}
                              onChange={(e) =>
                                updateNested(
                                  "resultsPage",
                                  "ctaButtonLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activePageSection === "testimonialsPage" && (
                    <>
                      <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-2xl font-extrabold text-slate-900">
                            Testimonials Page Header &amp; CTA
                          </h3>
                          <p className="text-sm text-slate-500">
                            Edit header copy &amp; CTA. Add or edit individual testimonials in Tab 5.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("testimonials")}
                          className="px-3.5 py-2 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs cursor-pointer"
                        >
                          Edit Testimonials &rarr;
                        </button>
                      </div>
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Eyebrow
                            </label>
                            <input
                              type="text"
                              value={content.testimonialsPage?.eyebrow || ""}
                              onChange={(e) =>
                                updateNested("testimonialsPage", "eyebrow", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Heading
                            </label>
                            <input
                              type="text"
                              value={content.testimonialsPage?.heading || ""}
                              onChange={(e) =>
                                updateNested("testimonialsPage", "heading", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Intro Lede
                          </label>
                          <textarea
                            rows={2}
                            value={content.testimonialsPage?.lede || ""}
                            onChange={(e) =>
                              updateNested("testimonialsPage", "lede", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>
                        <div className="pt-4 border-t border-slate-100 space-y-4">
                          <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                            Bottom Call-to-Action
                          </h4>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Heading
                            </label>
                            <input
                              type="text"
                              value={content.testimonialsPage?.ctaHeading || ""}
                              onChange={(e) =>
                                updateNested(
                                  "testimonialsPage",
                                  "ctaHeading",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Body
                            </label>
                            <textarea
                              rows={2}
                              value={content.testimonialsPage?.ctaBody || ""}
                              onChange={(e) =>
                                updateNested("testimonialsPage", "ctaBody", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              CTA Button Label
                            </label>
                            <input
                              type="text"
                              value={content.testimonialsPage?.ctaButtonLabel || ""}
                              onChange={(e) =>
                                updateNested(
                                  "testimonialsPage",
                                  "ctaButtonLabel",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activePageSection === "global" && (
                    <>
                      <div className="border-b border-slate-100 pb-4">
                        <h3 className="text-2xl font-extrabold text-slate-900">
                          Global, Navigation &amp; Footer
                        </h3>
                        <p className="text-sm text-slate-500">
                          Changes here update the header, footer, and every “Book a Call” button across the entire site.
                        </p>
                      </div>
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Brand Name (Navbar Logo Text)
                            </label>
                            <input
                              type="text"
                              value={content.global?.brandName || ""}
                              onChange={(e) =>
                                updateNested("global", "brandName", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Navbar CTA Button Label
                            </label>
                            <input
                              type="text"
                              value={content.global?.ctaLabel || ""}
                              onChange={(e) =>
                                updateNested("global", "ctaLabel", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Calendly Booking URL (used by all “Book a Call” buttons)
                          </label>
                          <input
                            type="url"
                            value={content.global?.calendlyUrl || ""}
                            onChange={(e) =>
                              updateNested("global", "calendlyUrl", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {(
                            [
                              ["navHome", "Nav: Home"],
                              ["navServices", "Nav: Services"],
                              ["navResults", "Nav: Results"],
                              ["navTestimonials", "Nav: Testimonials"],
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key}>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {label}
                              </label>
                              <input
                                type="text"
                                value={content.global?.[key] || ""}
                                onChange={(e) =>
                                  updateNested("global", key, e.target.value)
                                }
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                              />
                            </div>
                          ))}
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Footer Copyright Line
                          </label>
                          <input
                            type="text"
                            value={content.global?.footerCopyright || ""}
                            onChange={(e) =>
                              updateNested("global", "footerCopyright", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Optional Footer Contact Email
                            </label>
                            <input
                              type="email"
                              value={content.global?.contactEmail || ""}
                              onChange={(e) =>
                                updateNested("global", "contactEmail", e.target.value)
                              }
                              placeholder="gareth@example.com"
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Optional Footer LinkedIn URL
                            </label>
                            <input
                              type="url"
                              value={content.global?.linkedinUrl || ""}
                              onChange={(e) =>
                                updateNested("global", "linkedinUrl", e.target.value)
                              }
                              placeholder="https://linkedin.com/in/..."
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activePageSection === "seo" && (
                    <>
                      <div className="border-b border-slate-100 pb-4">
                        <h3 className="text-2xl font-extrabold text-slate-900">
                          SEO, AEO &amp; Social Link Sharing
                        </h3>
                        <p className="text-sm text-slate-500">
                          Control how Invincible Ink appears in Google, WhatsApp, LinkedIn, iMessage, and AI search assistants.
                        </p>
                      </div>

                      {/* Live Social Preview Card */}
                      <div className="p-4 rounded-xl bg-slate-100 border border-slate-200">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-2">
                          Live Social Share Card Preview
                        </p>
                        <div className="max-w-md rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                          {content.seo?.shareImage ? (
                            <img
                              src={content.seo.shareImage}
                              alt={content.seo?.shareImageAlt || "Share preview"}
                              className="w-full h-44 object-cover"
                            />
                          ) : (
                            <div className="w-full h-32 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center text-white text-sm font-bold">
                              {content.seo?.siteName || "Invincible Ink"} — Upload a share image below
                            </div>
                          )}
                          <div className="p-3.5">
                            <p className="text-[11px] uppercase text-slate-400 font-semibold">
                              {content.seo?.siteName || "Invincible Ink"}
                            </p>
                            <p className="text-sm font-bold text-slate-900 line-clamp-1">
                              {content.seo?.shareTitle || "Invincible Ink"}
                            </p>
                            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                              {content.seo?.shareDescription || ""}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Site Name
                            </label>
                            <input
                              type="text"
                              value={content.seo?.siteName || ""}
                              onChange={(e) =>
                                updateNested("seo", "siteName", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Social Share Title
                            </label>
                            <input
                              type="text"
                              value={content.seo?.shareTitle || ""}
                              onChange={(e) =>
                                updateNested("seo", "shareTitle", e.target.value)
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Social Share Description
                          </label>
                          <textarea
                            rows={2}
                            value={content.seo?.shareDescription || ""}
                            onChange={(e) =>
                              updateNested("seo", "shareDescription", e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        {renderPhotoUploader({
                          id: "seo-share-image",
                          label: "Social Link Share Image (1200×630 recommended)",
                          hint: "Shown when sharing links on LinkedIn, WhatsApp, X, or iMessage.",
                          src: content.seo?.shareImage || "",
                          alt: content.seo?.shareImageAlt || "",
                          onSrcChange: (url) =>
                            updateNested("seo", "shareImage", url),
                          onAltChange: (alt) =>
                            updateNested("seo", "shareImageAlt", alt),
                        })}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                          {(
                            [
                              ["homeTitle", "Home Page <title>"],
                              ["homeDescription", "Home Meta Description"],
                              ["servicesTitle", "Services Page <title>"],
                              ["servicesDescription", "Services Meta Description"],
                              ["resultsTitle", "Results Page <title>"],
                              ["resultsDescription", "Results Meta Description"],
                              ["testimonialsTitle", "Testimonials Page <title>"],
                              ["testimonialsDescription", "Testimonials Meta Description"],
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key}>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {label}
                              </label>
                              <input
                                type="text"
                                value={content.seo?.[key] || ""}
                                onChange={(e) =>
                                  updateNested("seo", key, e.target.value)
                                }
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="pt-3 border-t border-slate-100 space-y-3">
                          <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-widest">
                            AI &amp; Search Engine Optimization (AEO / GEO)
                          </h4>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Keywords
                            </label>
                            <input
                              type="text"
                              value={content.seo?.keywords || ""}
                              onChange={(e) =>
                                updateNested("seo", "keywords", e.target.value)
                              }
                              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              AEO Summary (for AI Search &amp; /llms.txt)
                            </label>
                            <textarea
                              rows={3}
                              value={content.seo?.aeoSummary || ""}
                              onChange={(e) =>
                                updateNested("seo", "aeoSummary", e.target.value)
                              }
                              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Target Audience
                            </label>
                            <input
                              type="text"
                              value={content.seo?.aeoTargetAudience || ""}
                              onChange={(e) =>
                                updateNested(
                                  "seo",
                                  "aeoTargetAudience",
                                  e.target.value
                                )
                              }
                              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Core Services List (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={content.seo?.aeoServices || ""}
                              onChange={(e) =>
                                updateNested("seo", "aeoServices", e.target.value)
                              }
                              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ===========================================================
                TAB 2: BRAND LOGOS CAROUSEL MANAGER
                =========================================================== */}
            {activeTab === "brands" && (
              <div className="space-y-8">
                {/* Upload New Logos Panel with Drag & Drop + Auto-Clean Background Removal */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-extrabold text-slate-900">
                        Upload Logos for the Moving Carousel
                      </h2>
                      <p className="text-sm text-slate-500 mt-0.5">
                        Upload one or multiple brand logos at once. Choose how you want backgrounds cleaned automatically — no Photoshop required!
                      </p>
                    </div>
                    <label className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer shadow-sm shrink-0">
                      <span>
                        {uploadingKey === "new-logos"
                          ? "Processing logos…"
                          : "+ Choose Logo File(s)"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        disabled={uploadingKey === "new-logos"}
                        onChange={(e) => {
                          handleNewLogosUpload(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  {/* Click or Drag & Drop Upload Box */}
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer?.files?.length) {
                        handleNewLogosUpload(e.dataTransfer.files);
                      }
                    }}
                    className="block rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50/80 transition-colors p-6 text-center cursor-pointer"
                  >
                    <p className="text-sm font-extrabold text-indigo-950">
                      {uploadingKey === "new-logos"
                        ? "Processing & uploading logo files…"
                        : "Click here or drag & drop logo images (PNG, JPG, WebP, SVG)"}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      New logos are added straight to the moving carousel — remember to click “Save &amp; Publish Live” when ready.
                    </p>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      disabled={uploadingKey === "new-logos"}
                      onChange={(e) => {
                        handleNewLogosUpload(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {(
                      [
                        [
                          "dark-bg",
                          "Auto-clean: Black/dark background → Transparent white",
                          "Strips near-black backgrounds and outputs crisp pure-white PNGs.",
                        ],
                        [
                          "light-bg",
                          "Auto-clean: White/light background → Transparent white",
                          "Strips white backgrounds and converts dark logos into pure-white PNGs.",
                        ],
                        [
                          "original",
                          "Keep original file as-is",
                          "Best for already-transparent white PNGs or SVG logos.",
                        ],
                      ] as [LogoCleanMode, string, string][]
                    ).map(([mode, title, desc]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setLogoCleanMode(mode)}
                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                          logoCleanMode === mode
                            ? "border-indigo-500 bg-indigo-50/70"
                            : "border-slate-200 bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        <div className="text-xs font-extrabold text-slate-900">
                          {title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Black Strip Preview */}
                <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
                  <div className="bg-white px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-extrabold text-slate-900">
                        Live Carousel Balance Preview
                      </h3>
                      <p className="text-xs text-slate-500">
                        Preview how every logo looks side-by-side on the black strip as you adjust individual scale sliders below.
                      </p>
                    </div>
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
                      {(content.brands || []).length} logos active
                    </span>
                  </div>
                  <div className="bg-black py-8 px-6 overflow-x-auto">
                    <div className="flex items-center gap-12 min-w-max">
                      {(content.brands || []).map((logo: any, idx: number) => (
                        <div
                          key={logo.id || idx}
                          className="h-16 w-32 md:h-20 md:w-40 flex items-center justify-center shrink-0"
                        >
                          <img
                            src={logo.src}
                            alt={logo.name}
                            className="max-h-full max-w-full object-contain grayscale opacity-75"
                            style={{ transform: `scale(${logo.scale ?? 1})` }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Individual Logo Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {(content.brands || []).map((logo: any, idx: number) => (
                    <div
                      key={logo.id || idx}
                      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
                    >
                      <div className="bg-black h-28 flex items-center justify-center p-4 overflow-hidden">
                        <div className="h-16 w-36 flex items-center justify-center">
                          <img
                            src={logo.src}
                            alt={logo.name}
                            className="max-h-full max-w-full object-contain"
                            style={{ transform: `scale(${logo.scale ?? 1})` }}
                          />
                        </div>
                      </div>

                      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">
                              Brand Name (Alt Text)
                            </label>
                            <input
                              type="text"
                              value={logo.name || ""}
                              onChange={(e) =>
                                updateArrayItem("brands", idx, {
                                  name: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
                              <span>Visual Size Balance</span>
                              <span className="text-indigo-600 tabular-nums">
                                {Math.round((logo.scale ?? 1) * 100)}% ({Number(logo.scale ?? 1).toFixed(2)}x)
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0.4"
                              max="2"
                              step="0.05"
                              value={logo.scale ?? 1}
                              onChange={(e) =>
                                updateArrayItem("brands", idx, {
                                  scale: parseFloat(e.target.value),
                                })
                              }
                              className="w-full accent-indigo-600"
                            />
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveArrayItem("brands", idx, -1)}
                              className="px-2 py-1 rounded-md border border-slate-200 text-xs font-bold text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Move left"
                            >
                              &larr;
                            </button>
                            <button
                              type="button"
                              disabled={idx === (content.brands || []).length - 1}
                              onClick={() => moveArrayItem("brands", idx, 1)}
                              className="px-2 py-1 rounded-md border border-slate-200 text-xs font-bold text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Move right"
                            >
                              &rarr;
                            </button>
                            <label className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                              <span>Replace</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleReplaceLogo(idx, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeArrayItem("brands", idx)}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ===========================================================
                TAB 3: SERVICES CARDS MANAGER
                =========================================================== */}
            {activeTab === "services" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Services Cards (/services)
                    </h2>
                    <p className="text-sm text-slate-500">
                      These render as a swipeable carousel on mobile and stacked parallax cards on desktop.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setContent((prev: any) => ({
                        ...prev,
                        services: [
                          ...(prev.services || []),
                          {
                            id: `service-${Date.now()}`,
                            title: "New Service",
                            desc: "Describe how this service helps clients stand out.",
                            theme: "indigo",
                            image: "",
                            imageAlt: "",
                          },
                        ],
                      }));
                      setDirty(true);
                    }}
                    className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm cursor-pointer"
                  >
                    + Add Service
                  </button>
                </div>

                <div className="space-y-5">
                  {(content.services || []).map((svc: any, idx: number) => {
                    const themePreview = getServiceTheme(svc.theme);
                    return (
                      <div
                        key={svc.id || idx}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-xl font-black text-sm border ${themePreview.bg} ${themePreview.border} ${themePreview.num}`}
                            >
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <h3 className="font-extrabold text-lg text-slate-900">
                              {svc.title || "Untitled Service"}
                            </h3>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveArrayItem("services", idx, -1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↑ Up
                            </button>
                            <button
                              type="button"
                              disabled={idx === (content.services || []).length - 1}
                              onClick={() => moveArrayItem("services", idx, 1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↓ Down
                            </button>
                            <button
                              type="button"
                              onClick={() => removeArrayItem("services", idx)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Service Title
                            </label>
                            <input
                              type="text"
                              value={svc.title || ""}
                              onChange={(e) =>
                                updateArrayItem("services", idx, {
                                  title: e.target.value,
                                })
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Card Accent Colour
                            </label>
                            <select
                              value={svc.theme || "indigo"}
                              onChange={(e) =>
                                updateArrayItem("services", idx, {
                                  theme: e.target.value,
                                })
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                            >
                              {THEME_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Description
                          </label>
                          <textarea
                            rows={3}
                            value={svc.desc || ""}
                            onChange={(e) =>
                              updateArrayItem("services", idx, {
                                desc: e.target.value,
                              })
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        {renderPhotoUploader({
                          id: `service-photo-${idx}`,
                          label: "Optional Service Card Photo",
                          hint: "Add an optional visual to display beside the service copy.",
                          src: svc.image || "",
                          alt: svc.imageAlt || "",
                          onSrcChange: (url) =>
                            updateArrayItem("services", idx, { image: url }),
                          onAltChange: (alt) =>
                            updateArrayItem("services", idx, { imageAlt: alt }),
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ===========================================================
                TAB 4: RESULTS / CASE STUDIES MANAGER
                =========================================================== */}
            {activeTab === "results" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Results &amp; Case Studies (/results)
                    </h2>
                    <p className="text-sm text-slate-500">
                      Upload photos, edit headline metrics, write full expandable case studies, or reorder projects.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setContent((prev: any) => ({
                        ...prev,
                        caseStudies: [
                          ...(prev.caseStudies || []),
                          {
                            id: `case-study-${Date.now()}`,
                            category: "Client Sector",
                            title: "New Case Study",
                            summary: "Summarize the brief and impact delivered.",
                            fullStory: "",
                            ctaLabel: "Read full case study",
                            theme: "indigo",
                            aspect: "square",
                            photo: "",
                            photoAlt: "",
                            stat1Value: "100%",
                            stat1Label: "Key Metric",
                            stat2Value: "",
                            stat2Label: "",
                            subNote: "",
                          },
                        ],
                      }));
                      setDirty(true);
                    }}
                    className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm cursor-pointer"
                  >
                    + Add Case Study
                  </button>
                </div>

                <div className="space-y-6">
                  {(content.caseStudies || []).map((cs: any, idx: number) => {
                    const t = getResultTheme(cs.theme);
                    return (
                      <div
                        key={cs.id || idx}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-4 h-4 rounded-full bg-gradient-to-br ${t.gradient}`}
                            />
                            <h3 className="font-extrabold text-lg text-slate-900">
                              #{idx + 1} · {cs.title || "Untitled Case Study"}
                            </h3>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveArrayItem("caseStudies", idx, -1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↑ Up
                            </button>
                            <button
                              type="button"
                              disabled={
                                idx === (content.caseStudies || []).length - 1
                              }
                              onClick={() => moveArrayItem("caseStudies", idx, 1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↓ Down
                            </button>
                            <button
                              type="button"
                              onClick={() => removeArrayItem("caseStudies", idx)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Category Eyebrow
                            </label>
                            <input
                              type="text"
                              value={cs.category || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  category: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Project Title
                            </label>
                            <input
                              type="text"
                              value={cs.title || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  title: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Gradient Theme
                            </label>
                            <select
                              value={cs.theme || "indigo"}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  theme: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                            >
                              {THEME_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Summary Paragraph
                          </label>
                          <textarea
                            rows={2}
                            value={cs.summary || ""}
                            onChange={(e) =>
                              updateArrayItem("caseStudies", idx, {
                                summary: e.target.value,
                              })
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Full Case Study Copy (opens when clicking “{cs.ctaLabel || "Read full case study"}”)
                          </label>
                          <textarea
                            rows={3}
                            value={cs.fullStory || ""}
                            onChange={(e) =>
                              updateArrayItem("caseStudies", idx, {
                                fullStory: e.target.value,
                              })
                            }
                            placeholder="Optional deeper story — leave blank to hide the expandable button."
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Stat #1 Value (e.g. 4M+)
                            </label>
                            <input
                              type="text"
                              value={cs.stat1Value || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  stat1Value: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Stat #1 Label
                            </label>
                            <input
                              type="text"
                              value={cs.stat1Label || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  stat1Label: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Stat #2 Value (optional)
                            </label>
                            <input
                              type="text"
                              value={cs.stat2Value || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  stat2Value: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Stat #2 Label (optional)
                            </label>
                            <input
                              type="text"
                              value={cs.stat2Label || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  stat2Label: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Bottom Caption / Sub-note (optional)
                            </label>
                            <input
                              type="text"
                              value={cs.subNote || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  subNote: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Card Shape
                            </label>
                            <select
                              value={cs.aspect || "square"}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  aspect: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            >
                              <option value="square">Square (1:1)</option>
                              <option value="landscape">Landscape (4:3)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Link Text
                            </label>
                            <input
                              type="text"
                              value={cs.ctaLabel || ""}
                              onChange={(e) =>
                                updateArrayItem("caseStudies", idx, {
                                  ctaLabel: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                            />
                          </div>
                        </div>

                        {renderPhotoUploader({
                          id: `case-study-photo-${idx}`,
                          label: "Case Study Photo",
                          hint: "Upload a campaign or client photo — it blends smoothly behind the headline stats.",
                          src: cs.photo || "",
                          alt: cs.photoAlt || "",
                          onSrcChange: (url) =>
                            updateArrayItem("caseStudies", idx, { photo: url }),
                          onAltChange: (alt) =>
                            updateArrayItem("caseStudies", idx, { photoAlt: alt }),
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ===========================================================
                TAB 5: TESTIMONIALS MANAGER
                =========================================================== */}
            {activeTab === "testimonials" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Testimonials (/testimonials)
                    </h2>
                    <p className="text-sm text-slate-500">
                      Add, reorder, or update client testimonials and optional author headshots.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setContent((prev: any) => ({
                        ...prev,
                        testimonials: [
                          ...(prev.testimonials || []),
                          {
                            id: `testimonial-${Date.now()}`,
                            quotes: [
                              "Add the client quote here. Separate paragraphs with a blank line.",
                            ],
                            author: "Client Name",
                            role: "Role, Company",
                            photo: "",
                            photoAlt: "",
                          },
                        ],
                      }));
                      setDirty(true);
                    }}
                    className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm cursor-pointer"
                  >
                    + Add Testimonial
                  </button>
                </div>

                <div className="space-y-5">
                  {(content.testimonials || []).map((item: any, idx: number) => {
                    const quotesJoined = Array.isArray(item.quotes)
                      ? item.quotes.join("\n\n")
                      : String(item.quotes || "");
                    return (
                      <div
                        key={item.id || idx}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <h3 className="font-extrabold text-lg text-slate-900">
                            #{idx + 1} · {item.author || "New Testimonial"}
                          </h3>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveArrayItem("testimonials", idx, -1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↑ Up
                            </button>
                            <button
                              type="button"
                              disabled={
                                idx === (content.testimonials || []).length - 1
                              }
                              onClick={() => moveArrayItem("testimonials", idx, 1)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-30 cursor-pointer"
                            >
                              ↓ Down
                            </button>
                            <button
                              type="button"
                              onClick={() => removeArrayItem("testimonials", idx)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Author Name
                            </label>
                            <input
                              type="text"
                              value={item.author || ""}
                              onChange={(e) =>
                                updateArrayItem("testimonials", idx, {
                                  author: e.target.value,
                                })
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Role &amp; Company
                            </label>
                            <input
                              type="text"
                              value={item.role || ""}
                              onChange={(e) =>
                                updateArrayItem("testimonials", idx, {
                                  role: e.target.value,
                                })
                              }
                              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Quote Paragraphs (separate multiple paragraphs with a blank line)
                          </label>
                          <textarea
                            rows={5}
                            value={quotesJoined}
                            onChange={(e) => {
                              const paragraphs = e.target.value
                                .split(/\n\s*\n/)
                                .map((s) => s.trim())
                                .filter(Boolean);
                              updateArrayItem("testimonials", idx, {
                                quotes: paragraphs.length ? paragraphs : [""],
                              });
                            }}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                          />
                        </div>

                        {renderPhotoUploader({
                          id: `testimonial-photo-${idx}`,
                          label: "Optional Author Headshot",
                          hint: "Displays as a circular portrait next to their name.",
                          src: item.photo || "",
                          alt: item.photoAlt || "",
                          onSrcChange: (url) =>
                            updateArrayItem("testimonials", idx, { photo: url }),
                          onAltChange: (alt) =>
                            updateArrayItem("testimonials", idx, {
                              photoAlt: alt,
                            }),
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ===========================================================
                TAB 6: ANALYTICS, ADMIN ACCOUNTS & BACKUP
                =========================================================== */}
            {activeTab === "settings" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Analytics Panel */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Live Site Analytics
                    </h2>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-100">
                        <p className="text-xs font-bold text-indigo-700 uppercase">
                          Total Pageviews
                        </p>
                        <p className="text-3xl font-black text-indigo-950 mt-1 tabular-nums">
                          {analytics.pageviews || 0}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100">
                        <p className="text-xs font-bold text-emerald-700 uppercase">
                          “Book a Call” Clicks
                        </p>
                        <p className="text-3xl font-black text-emerald-950 mt-1 tabular-nums">
                          {(analytics.ctaClicks || []).length}
                        </p>
                      </div>
                    </div>

                    {Object.keys(analytics.pageCounts || {}).length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">
                          Views by Page
                        </h3>
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                          {Object.entries(analytics.pageCounts).map(
                            ([page, count]) => (
                              <div
                                key={page}
                                className="px-4 py-2.5 flex items-center justify-between text-sm bg-white"
                              >
                                <span className="font-mono text-slate-700">
                                  {page}
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {count}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {(analytics.ctaClicks || []).length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">
                          Recent “Book a Call” Clicks
                        </h3>
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-56 overflow-y-auto">
                          {analytics.ctaClicks.slice(0, 15).map((click, i) => (
                            <div
                              key={i}
                              className="px-4 py-2 text-xs flex items-center justify-between gap-2 bg-white"
                            >
                              <span className="font-semibold text-slate-800">
                                {click.page} ({click.source})
                              </span>
                              <span className="text-slate-400 tabular-nums">
                                {new Date(click.timestamp).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <form
                      onSubmit={handleSaveGa4}
                      className="pt-4 border-t border-slate-100 space-y-2.5"
                    >
                      <label className="block text-xs font-bold text-slate-700">
                        Optional Google Analytics 4 (GA4) Measurement ID
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={ga4Input}
                          onChange={(e) => setGa4Input(e.target.value)}
                          placeholder="G-XXXXXXXXXX"
                          className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Save GA4 ID
                        </button>
                      </div>
                    </form>
                  </div>
                </div>

                {/* Admin Access & Backup Panel */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
                    <div>
                      <h2 className="text-xl font-extrabold text-slate-900">
                        Admin Users
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Add Gareth or another collaborator so they can log in at <code className="bg-slate-100 px-1 rounded">/admin</code> with their own email &amp; password.
                      </p>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {accounts.map((acc) => (
                        <div
                          key={acc.email}
                          className="px-4 py-3 flex items-center justify-between gap-2 bg-white"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {acc.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {acc.email} ·{" "}
                              {acc.passwordHash
                                ? "Password set"
                                : "Awaiting first-time password"}
                            </p>
                          </div>
                          {acc.email.toLowerCase() !== PRIMARY_OWNER_EMAIL && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAdminAccount(acc.email)}
                              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAddAdminAccount} className="space-y-3 pt-2">
                      <p className="text-xs font-bold text-slate-700">
                        Add Authorized Admin
                      </p>
                      <input
                        type="text"
                        required
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Full name (e.g. Gareth)"
                        className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <input
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="email@example.com"
                        className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <button
                        type="submit"
                        className="w-full px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Grant Admin Access
                      </button>
                      {adminAccountMsg && (
                        <p className="text-xs font-semibold text-indigo-700">
                          {adminAccountMsg}
                        </p>
                      )}
                    </form>
                  </div>

                  {/* Backup & Reset */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Backup &amp; Reset
                    </h2>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                      >
                        Download JSON Backup
                      </button>
                      <button
                        type="button"
                        onClick={() => importJsonRef.current?.click()}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                      >
                        Import JSON Backup
                      </button>
                      <input
                        ref={importJsonRef}
                        type="file"
                        accept="application/json"
                        className="sr-only"
                        onChange={handleImportBackup}
                      />
                      <button
                        type="button"
                        onClick={handleResetToDefaults}
                        className="px-4 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 cursor-pointer"
                      >
                        Reset to Defaults
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
