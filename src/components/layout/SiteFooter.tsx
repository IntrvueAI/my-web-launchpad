import { Link } from "react-router-dom";
import { COMPANY, companyFooterLine } from "@/config/company";

/** Legally required company notice + links, rendered on every page. Keep this minimal — it is a
 *  compliance notice, not a marketing footer. */
export function SiteFooter() {
  return (
    <footer className="border-t bg-muted/30 py-6 text-xs text-muted-foreground">
      <div className="container mx-auto flex max-w-7xl flex-col items-center gap-3 px-4 text-center md:flex-row md:justify-between md:text-left">
        <p className="max-w-2xl leading-relaxed">{companyFooterLine()}</p>
        <div className="flex shrink-0 items-center gap-4">
          <Link to="/privacy" className="hover:text-foreground hover:underline">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-foreground hover:underline">
            Terms of Service
          </Link>
          <a href={`mailto:${COMPANY.supportEmail}`} className="hover:text-foreground hover:underline">
            {COMPANY.supportEmail}
          </a>
        </div>
      </div>
    </footer>
  );
}
