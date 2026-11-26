import { VocabularyEditor } from "../../../../../features/vocabulary/authoring/vocabulary-editor";
import { notFound } from "next/navigation";
export default async function EditVocabularyPage({ params }: { params: Promise<{ wordId: string }> }) {
  const resolvedParams = await params;
  const wordId = resolvedParams?.wordId;
  if (!wordId) notFound();
  return <VocabularyEditor wordId={wordId} />;
}
