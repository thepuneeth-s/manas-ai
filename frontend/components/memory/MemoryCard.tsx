type MemoryCardProps = {
  title: string;
  content: string;
};

export function MemoryCard({ title, content }: MemoryCardProps) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
      <h3 className="font-medium text-white">{title}</h3>
      <p className="mt-2 text-sm text-white/65">{content}</p>
    </div>
  );
}
