import * as React from "react";

/**
 * Single-ink editorial monogram combining a crisp V silhouette and fountain-pen nib.
 * Designed to stay sharp at 16px favicon and 32px header sizes without blurs or gradients.
 */
export function VelluraLogo(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path
        d="M5.5 6.5L16 26.5L26.5 6.5"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 14.5V26.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="16" cy="12.5" r="1.6" fill="currentColor" />
      <path
        d="M4 6.5H8.5M23.5 6.5H28"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
