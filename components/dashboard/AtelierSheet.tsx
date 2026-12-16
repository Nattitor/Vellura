import { useId } from "react";
import styles from "./AtelierSheet.module.css";

export interface AtelierSheetProps {
  title: string;
  description: string;
  steps: string[];
  hint: string;
}

const EDITORIAL_TAIL_RE = /^(.*) (the \S+ \S+|(?:la|a) \S+|l’\S+)$/u;

function splitEditorialTitle(title: string): { lead: string; accent: string } {
  const trimmed = title.trim();
  const match = EDITORIAL_TAIL_RE.exec(trimmed);
  return match ? { lead: match[1], accent: match[2] } : { lead: trimmed, accent: "" };
}

export default function AtelierSheet({
  title,
  description,
  steps,
  hint,
}: AtelierSheetProps) {
  const headingId = useId();
  const { lead, accent } = splitEditorialTitle(title);

  return (
    <section className={styles.sheet} aria-labelledby={headingId}>
      <div className={styles.composition}>
        <h2 id={headingId} className={styles.title}>
          {lead}
          {accent ? (
            <>
              {" "}
              <em className={styles.titleItalic}>{accent}</em>
            </>
          ) : null}
        </h2>

        {description ? (
          <p className={styles.description}>{description}</p>
        ) : null}

        {steps.length > 0 ? (
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li key={`${index}-${step}`} className={styles.stepItem}>
                <span aria-hidden="true" className={styles.stepNumeral}>
                  {index + 1}.
                </span>
                <span className={styles.stepText}>{step}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      <footer className={styles.footer}>
        {hint ? <p className={styles.hint}>{hint}</p> : null}

        <div className={styles.signatureWrap} aria-hidden="true">
          <svg
            viewBox="0 0 136 54"
            fill="none"
            focusable="false"
            xmlns="http://www.w3.org/2000/svg"
            className={styles.signatureSvg}
          >
            {/* Primary continuous pen stroke: open calligraphic V with exit flourish */}
            <path
              pathLength={100}
              d="M10 18 C14 12 20 10 25 14 C31 19 39 34 46 43 C48.5 46 51 45 54 39 C60 28 67 18 74 12 C77 9.5 80 11 78 16 C75 24 74 33 83 34 C95 35.5 111 29 126 26"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.signatureStroke}
            />
            {/* Subtle fountain-pen nib flex along the descending stroke */}
            <path
              pathLength={100}
              d="M25 14 C31 19 39 34 46 43"
              stroke="currentColor"
              strokeWidth="2.45"
              strokeLinecap="round"
              className={styles.signatureAccent}
            />
          </svg>
        </div>
      </footer>
    </section>
  );
}
