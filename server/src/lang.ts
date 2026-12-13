// Interface language for user-facing messages. The web client sends "X-Lang: ar" or "X-Lang: en" (default ar).
export const pickLang = (req: any): "ar" | "en" =>
  String(req?.header?.("X-Lang") || "ar").startsWith("en") ? "en" : "ar";

export const say = (req: any, ar: string, en: string) => (pickLang(req) === "en" ? en : ar);
