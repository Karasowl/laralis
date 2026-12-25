'use client';

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { ChevronLeft } from "lucide-react";
import { usePageTitle } from "./page-title";

export interface PageHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  subtitle?: string;
  description?: string;
  actions?: React.ReactNode;
  backHref?: string;
}

const PageHeader = React.forwardRef<HTMLDivElement, PageHeaderProps>(
  ({ className, title, subtitle, description, actions, backHref, children, ...props }, ref) => {
    const t = useTranslations('common');
    usePageTitle(title);

    return (
      <div
        ref={ref}
        className={cn(
          "flex flex-col gap-4 pb-4 sm:pb-6 lg:pb-8 border-b border-border/40",
          className
        )}
        {...props}
      >
        {/* When the buttons leave no room for the title, they go below it */}
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2 sm:flex-1 sm:basis-60">
            {backHref && (
              <Link
                href={backHref}
                className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground touch:min-h-11"
              >
                <ChevronLeft className="h-4 w-4" />
                {t('back')}
              </Link>
            )}
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {(subtitle || description) && (
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {subtitle || description}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex max-w-full flex-wrap items-center justify-end gap-2 sm:ml-auto">
              {actions}
            </div>
          )}
        </div>
        {children}
      </div>
    );
  }
);
PageHeader.displayName = "PageHeader";

export { PageHeader };