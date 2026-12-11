type ChatMessageProps = {
  content: string;
};

export function ChatMessage({ content }: ChatMessageProps) {
  return <div className="font-response rounded-2xl bg-white/5 px-4 py-3 text-sm leading-relaxed text-white/80">{content}</div>;
}
