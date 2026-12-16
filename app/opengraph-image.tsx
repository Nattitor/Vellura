import { ImageResponse } from "next/og";

export const alt = "Vellura — Cover letters grounded in your work";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F6F3EC",
          color: "#181614",
          padding: "64px 72px",
          fontFamily: "Georgia, serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              backgroundColor: "#1B365D",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            V
          </div>
          <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            Vellura
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "860px",
            backgroundColor: "#FFFFFF",
            border: "1px solid #DDD6C9",
            borderRadius: "12px",
            padding: "44px 48px",
          }}
        >
          <div style={{ fontSize: "54px", lineHeight: 1.1, fontWeight: 600 }}>
            Cover letters grounded in your actual work.
          </div>
          <div style={{ fontSize: "24px", lineHeight: 1.45, color: "#57524A", fontFamily: "sans-serif" }}>
            Keep your resume on file once, pair it with any job posting, edit every word on paper, and export a clean PDF.
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "20px", color: "#5C564D", fontFamily: "sans-serif" }}>
          <span>5 free letters daily · No card required</span>
          <span>EN · ES · FR · PT</span>
        </div>
      </div>
    ),
    size
  );
}
