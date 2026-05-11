import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SentinAI Guard",
  description: "Solana AI agent safety dashboard",
};

const suppressTalismanExtensionErrors = `
(() => {
  const TALISMAN_EXTENSION_ID = "fijngjgcjhjmmpcmkeiomlglpeiijkld";
  const TALISMAN_ONBOARDING_ERROR = "Talisman extension has not been configured yet";

  function serializeErrorLike(value) {
    if (!value) return "";
    if (typeof value === "string") return value;
    const message = typeof value.message === "string" ? value.message : "";
    const stack = typeof value.stack === "string" ? value.stack : "";
    const source = typeof value.filename === "string" ? value.filename : "";
    return [message, stack, source].join("\\n");
  }

  function isTalismanError(value) {
    const text = serializeErrorLike(value);
    return (
      text.includes(TALISMAN_ONBOARDING_ERROR) ||
      text.includes("chrome-extension://" + TALISMAN_EXTENSION_ID)
    );
  }

  window.addEventListener(
    "error",
    (event) => {
      if (isTalismanError(event.error) || isTalismanError(event.message) || isTalismanError(event.filename)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener(
    "unhandledrejection",
    (event) => {
      if (isTalismanError(event.reason)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: suppressTalismanExtensionErrors }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
