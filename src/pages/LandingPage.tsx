import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileSearch, Scale, Lightbulb, Menu, X } from 'lucide-react';
import { EcoLogo } from '@/components/ui/eco-logo';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { BottleIntelligenceVisual } from '@/components/landing/BottleIntelligenceVisual';

const FEATURES = [
  {
    title: 'Intelligent Document Extraction',
    description:
      'Extract packaging materials, weights, and supplier declarations from PDFs and spreadsheets with human verification.',
    icon: FileSearch,
  },
  {
    title: 'EU Compliance Assessment',
    description:
      'Evaluate bottle components against applicable European Union packaging requirements with explicit PASS, FAIL, UNKNOWN, and CONFLICT outcomes.',
    icon: Scale,
  },
  {
    title: 'Evidence-Based Recommendations',
    description:
      'Trace every gap back to its source document and track prioritized corrective actions.',
    icon: Lightbulb,
  },
];

const HOW_IT_WORKS = [
  { step: '01', title: 'Import', detail: 'Upload supplier specifications and certificates.' },
  { step: '02', title: 'Extract', detail: 'Parse component attributes with AI.' },
  { step: '03', title: 'Validate', detail: 'Flag missing, expired, or conflicting data.' },
  { step: '04', title: 'Assess', detail: 'Evaluate against applicable EU requirements.' },
  { step: '05', title: 'Improve', detail: 'Act on traceable recommendations.' },
];

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <EcoLogo />
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Primary navigation" className="hidden sm:flex items-center gap-6 text-sm">
            <a
              href="#features"
              className="text-muted-foreground hover:text-foreground transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="text-muted-foreground hover:text-foreground transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              How It Works
            </a>
            <ThemeToggle />
            <Button asChild size="sm">
              <Link to="/workspace">Explore Workspace</Link>
            </Button>
          </nav>

          {/* Mobile Navigation Controls */}
          <div className="flex items-center gap-1.5 sm:hidden">
            <ThemeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-border bg-surface px-4 py-3 space-y-2.5 sm:hidden"
          >
            <div className="flex flex-col space-y-1.5 text-sm">
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 text-muted-foreground hover:text-foreground"
              >
                Features
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 text-muted-foreground hover:text-foreground"
              >
                How It Works
              </a>
            </div>
            <Button asChild size="sm" className="w-full">
              <Link to="/workspace" onClick={() => setMobileMenuOpen(false)}>
                Explore Workspace
              </Link>
            </Button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-medium tracking-wide text-primary">
                Intelligent Packaging. Traceable Compliance.
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl sm:leading-[1.15]">
                Make Packaging Compliance Clear, Traceable &amp; Sustainable.
              </h1>
              <p className="max-w-lg text-sm sm:text-base text-muted-foreground leading-relaxed">
                Transform packaging documents into structured insights and understand your
                compliance gaps with EcoTrace.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button asChild className="active:scale-[0.99] transition-transform">
                  <Link to="/workspace">
                    Explore Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="active:scale-[0.99] transition-transform">
                  <a href="#features">Learn More</a>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <BottleIntelligenceVisual />
            </div>
          </div>
        </section>

        {/* Three Feature Cards */}
        <section
          id="features"
          className="scroll-mt-14 border-t border-border bg-surface/60 py-14 sm:py-16"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 shadow-soft transition-all duration-150 hover:border-primary/40 hover:shadow-card"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h2 className="mt-4 text-sm font-semibold text-foreground">{feat.title}</h2>
                    <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Five-Step How It Works */}
        <section id="how-it-works" className="scroll-mt-14 border-t border-border py-14 sm:py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8">
              <p className="text-xs font-medium text-primary">How It Works</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                Import → Extract → Validate → Assess → Improve
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              {HOW_IT_WORKS.map((item) => (
                <div
                  key={item.step}
                  className="flex flex-col rounded-lg border border-border bg-surface p-4 shadow-soft transition-colors hover:border-primary/35"
                >
                  <span className="font-mono text-xs font-semibold text-primary">
                    {item.step}
                  </span>
                  <h3 className="mt-2.5 text-sm font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Compact Minimal Footer */}
      <footer className="border-t border-border bg-surface py-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2.5">
            <EcoLogo />
            <span className="hidden sm:inline text-border">|</span>
            <span>Intelligent Packaging. Traceable Compliance.</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-foreground transition-colors">
              How It Works
            </a>
            <Link to="/workspace" className="font-medium text-primary hover:underline">
              Explore Workspace
            </Link>
            <span>&copy; 2026 EcoTrace POC.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
