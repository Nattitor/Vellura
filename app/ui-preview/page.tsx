import { notFound } from "next/navigation";
import { PreviewScreen, PreviewWorkbench } from "./preview-workbench";

export const metadata = {
  title: "Vellura · Vista previa local",
  robots: { index: false, follow: false },
};

// No auth bypass: this route renders fixtures only, never server account data.
// In production the route is unavailable, regardless of its query parameters.
export default async function UiPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ frame?: string; screen?: string; width?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();

  const params = await searchParams;
  return params.frame === "1" ? (
    <PreviewScreen screen={params.screen || "workspace"} />
  ) : (
    <PreviewWorkbench screen={params.screen} width={Number(params.width) || 1280} />
  );
}
