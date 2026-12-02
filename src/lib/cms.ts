export interface BrandLogo {
  id: string;
  name: string;
  src: string;
  scale: number;
}

export interface ServiceItem {
  id: string;
  title: string;
  desc: string;
  theme: string;
  image?: string;
  imageAlt?: string;
}

export interface CaseStudyItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  fullStory?: string;
  ctaLabel?: string;
  theme: string;
  aspect?: "square" | "landscape";
  photo?: string;
  photoAlt?: string;
  stat1Value?: string;
  stat1Label?: string;
  stat2Value?: string;
  stat2Label?: string;
  subNote?: string;
}

export interface TestimonialItem {
  id: string;
  quotes: string[];
  author: string;
  role: string;
  photo?: string;
  photoAlt?: string;
}

export const SERVICE_THEME_CLASSES: Record<
  string,
  { bg: string; border: string; num: string }
> = {
  indigo: {
    bg: "bg-indigo-50",
    border: "border-indigo-100",
    num: "text-indigo-600",
  },
  blue: {
    bg: "bg-blue-50",
    border: "border-blue-100",
    num: "text-blue-600",
  },
  emerald: {
    bg: "bg-emerald-50",
    border: "border-emerald-100",
    num: "text-emerald-600",
  },
  violet: {
    bg: "bg-violet-50",
    border: "border-violet-100",
    num: "text-violet-600",
  },
  rose: {
    bg: "bg-rose-50",
    border: "border-rose-100",
    num: "text-rose-600",
  },
  amber: {
    bg: "bg-amber-50",
    border: "border-amber-100",
    num: "text-amber-600",
  },
  slate: {
    bg: "bg-slate-100",
    border: "border-slate-200",
    num: "text-slate-600",
  },
};

export const RESULT_THEME_CLASSES: Record<
  string,
  { gradient: string; link: string; note: string }
> = {
  indigo: {
    gradient: "from-indigo-500 to-purple-600",
    link: "text-indigo-600 hover:text-indigo-700",
    note: "text-indigo-50",
  },
  emerald: {
    gradient: "from-emerald-400 to-teal-600",
    link: "text-emerald-600 hover:text-emerald-700",
    note: "text-emerald-50",
  },
  rose: {
    gradient: "from-rose-400 to-orange-500",
    link: "text-rose-600 hover:text-rose-700",
    note: "text-rose-50",
  },
  blue: {
    gradient: "from-blue-500 to-indigo-800",
    link: "text-blue-600 hover:text-blue-700",
    note: "text-blue-50",
  },
  violet: {
    gradient: "from-violet-500 to-fuchsia-600",
    link: "text-violet-600 hover:text-violet-700",
    note: "text-violet-50",
  },
  amber: {
    gradient: "from-amber-400 to-orange-600",
    link: "text-amber-600 hover:text-amber-700",
    note: "text-amber-50",
  },
  slate: {
    gradient: "from-slate-700 to-slate-900",
    link: "text-slate-700 hover:text-slate-900",
    note: "text-slate-200",
  },
};

export function getServiceTheme(theme?: string) {
  return SERVICE_THEME_CLASSES[theme || "indigo"] || SERVICE_THEME_CLASSES.indigo;
}

export function getResultTheme(theme?: string) {
  return RESULT_THEME_CLASSES[theme || "indigo"] || RESULT_THEME_CLASSES.indigo;
}
