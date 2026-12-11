type ErrorStateProps = {
  message?: string;
};

export function ErrorState({ message = 'Something went wrong.' }: ErrorStateProps) {
  return (
    <div className="rounded-3xl border border-red-500/20 bg-red-500/10 px-6 py-8 text-sm text-red-100 backdrop-blur">
      {message}
    </div>
  );
}
