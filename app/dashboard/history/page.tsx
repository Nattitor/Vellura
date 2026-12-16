import { getDocuments } from "@/app/actions/documents";
import HistoryList from "./HistoryList";

export const metadata = {
  title: "Applications | Vellura",
  description: "Review your saved cover letters, original job postings, and PDF exports.",
};

export default async function HistoryPage() {
  const documents = await getDocuments();

  return (
    <div className="flex-1 overflow-y-auto bg-background px-4 py-6 sm:px-6 sm:py-8">
      <div className="max-w-6xl mx-auto">
        <HistoryList initialDocuments={documents} />
      </div>
    </div>
  );
}
