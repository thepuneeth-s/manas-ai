type PageHeaderProps = {
  title: string;
  description?: string;
};

export function PageHeader({ title, description }: PageHeaderProps) {
  return (
    <header className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight text-white">{title}</h1>
      {description ? <p className="max-w-2xl text-sm leading-6 text-white/65">{description}</p> : null}
    </header>
  );
}
