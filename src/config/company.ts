// Single source of truth for the legal/company facts that appear across the site: the footer,
// the Privacy Policy and Terms of Service pages, sign-up consent copy, checkout, and transactional
// emails. Update here only — never hard-code these values in page copy.
export const COMPANY = {
  legalName: "IKYK Limited",
  tradingName: "Intrvue",
  companyNumber: "16214136",
  jurisdiction: "England and Wales",
  registeredOffice: "Office 86-90, Paul Street, 3rd Floor, London, United Kingdom, EC2A 4NE",
  icoRegistrationNumber: "C2113037",
  privacyEmail: "founders@intrvue.ai",
  supportEmail: "founders@intrvue.ai",
  privacyPolicyDate: "10 December 2026",
  termsDate: "10 December 2026",
  // Supabase project taomiruvnsmfbncxpodd runs in AWS eu-west-1 (Dublin, Ireland) — EU, not UK.
  supabaseRegion: "Dublin, Ireland (EU)",
  anamProcessingLocations: "United Kingdom",
  emailProvider: "Resend",
  emailProviderLocation: "United States",
} as const;

/** "Intrvue is a trading name of IKYK Limited, registered in England and Wales, company number
 *  16214136. ICO registration: ..." — the short line every footer and transactional email shows.
 *  The full registered office address lives on the Terms/Privacy pages (section 1), one click
 *  away — UK trading-disclosure rules require it to be reasonably accessible, not on every page. */
export const companyFooterLine = () =>
  `${COMPANY.tradingName} is a trading name of ${COMPANY.legalName}, registered in ${COMPANY.jurisdiction}, ` +
  `company number ${COMPANY.companyNumber}. ICO registration: ${COMPANY.icoRegistrationNumber}.`;
