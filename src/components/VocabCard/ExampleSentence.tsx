interface Props {
  sentence: string;
  sentenceTranslation?: string | null;
}

export default function ExampleSentence({ sentence, sentenceTranslation }: Props) {
  return (
    <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
      <p className="text-base font-jp text-gray-800 leading-relaxed">{sentence}</p>
      {sentenceTranslation && (
        <p className="text-sm text-gray-500 italic leading-snug">{sentenceTranslation}</p>
      )}
    </div>
  );
}
