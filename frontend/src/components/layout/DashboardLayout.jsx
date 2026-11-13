export default function DashboardLayout({ title, subtitle, actions, children }) {
  return (
    <div className="w-full text-ink">
      <div className="w-full">
        {(title || actions) && (
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              {title && (
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink md:text-3xl">
                  {title}
                </h1>
              )}
              {subtitle && (
                <p className="mt-1.5 text-xs sm:text-sm text-ink-secondary max-w-3xl leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
          </header>
        )}
        {children}
      </div>
    </div>
  );
}
