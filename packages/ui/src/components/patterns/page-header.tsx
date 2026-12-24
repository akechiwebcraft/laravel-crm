import * as React from "react";

import { cn } from "@/lib/utils";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../ui/breadcrumb";

export interface PageHeaderCrumb {
  label: string;
  href?: string;
}

export interface PageHeaderProps
  extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: PageHeaderCrumb[];
  /** Right-aligned actions (e.g. buttons). */
  actions?: React.ReactNode;
  /** Leading icon rendered beside the title. */
  icon?: React.ReactNode;
  /** Badge rendered inline after the title (e.g. a status Badge). */
  badge?: React.ReactNode;
}

/**
 * A reusable page heading block: optional breadcrumbs, an `<h1>` title with an
 * optional leading icon and trailing badge, an optional description, and
 * right-aligned actions. Stacks on mobile, becomes a row at >=sm.
 */
function PageHeader({
  className,
  title,
  description,
  breadcrumbs,
  actions,
  icon,
  badge,
  ...props
}: PageHeaderProps) {
  return (
    <div
      data-slot="page-header"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    >
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Breadcrumb>
          <BreadcrumbList>
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <React.Fragment key={`${crumb.label}-${index}`}>
                  <BreadcrumbItem>
                    {isLast || !crumb.href ? (
                      <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink href={crumb.href}>
                        {crumb.label}
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {isLast ? null : <BreadcrumbSeparator />}
                </React.Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2.5">
            {icon ? (
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5"
              >
                {icon}
              </span>
            ) : null}
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {badge ? <span className="shrink-0">{badge}</span> : null}
          </div>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2 sm:ms-auto">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export { PageHeader };
