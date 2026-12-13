import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { COMPANY } from "@/config/company";

/** Public, indexable Terms of Service — no login required. Wording is supplied verbatim by the
 *  company's solicitor-drafted terms; only the company-identity facts are sourced from
 *  src/config/company.ts so there is one place to update them. */
export default function Terms() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link to="/" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>
      <article className="prose prose-sm sm:prose-base dark:prose-invert max-w-none">
        <h1>Terms of Service</h1>
        <p className="text-muted-foreground">Last updated: {COMPANY.termsDate}</p>

        <p>
          These terms are the agreement between you and {COMPANY.legalName} when you use{" "}
          {COMPANY.tradingName}. By creating an account you agree to them. Please read them with
          our <Link to="/privacy">Privacy Policy</Link>.
        </p>

        <h2 id="who-we-are">1. Who we are</h2>
        <p>
          {COMPANY.tradingName} (intrvue.ai) is a trading name of {COMPANY.legalName}, registered
          in {COMPANY.jurisdiction} with company number {COMPANY.companyNumber}. Our registered
          office is {COMPANY.registeredOffice}. You can contact us at{" "}
          <a href={`mailto:${COMPANY.supportEmail}`}>{COMPANY.supportEmail}</a>.
        </p>

        <h2 id="who-can-use">2. Who can use {COMPANY.tradingName}</h2>
        <p>
          You must be aged 18 or over and the parent or legal guardian of any child you add to
          your account. Children cannot create accounts.
        </p>
        <p>
          You are responsible for your child's use of {COMPANY.tradingName}. Practice interviews
          are not monitored live by our team, so we ask that an adult is nearby while a child
          practises.
        </p>
        <p>{COMPANY.tradingName} is intended for families preparing for school admissions in the United Kingdom.</p>

        <h2 id="your-account">3. Your account</h2>
        <p>
          Keep your login details private and give us accurate information. Tell us straight away
          at <a href={`mailto:${COMPANY.supportEmail}`}>{COMPANY.supportEmail}</a> if you think
          someone else has accessed your account. One account is for one household. You can close
          your account at any time in settings or by emailing us.
        </p>

        <h2 id="what-we-provide">4. What {COMPANY.tradingName} provides</h2>
        <p>
          {COMPANY.tradingName} provides AI-led practice interviews for the 11+, a written
          transcript of each practice, and AI-generated feedback. New accounts can take one free
          demo interview. Further interviews are paid for with credits.
        </p>
        <p>The interviewer is an AI avatar. It is not a person, a teacher or an admissions tutor.</p>

        <h2 id="what-we-do-not-promise">5. What {COMPANY.tradingName} does not promise</h2>
        <ul>
          <li>{COMPANY.tradingName} is practice. We do not guarantee an interview invitation, an offer or a place at any school.</li>
          <li>We are not affiliated with, endorsed by or acting for any school, and we do not claim to reproduce any school's actual interview.</li>
          <li>AI questions and feedback can be inaccurate or incomplete. Treat feedback as one input alongside your own judgement.</li>
          <li>{COMPANY.tradingName} is not tutoring, educational assessment or professional advice.</li>
        </ul>

        <h2 id="credits-and-payment">6. Credits and payment</h2>
        <ul>
          <li>Interviews beyond the free demo are paid for with credits. One credit pays for one practice interview unless the product page says otherwise.</li>
          <li>Prices are shown in pounds sterling at checkout and include any taxes that apply. Payment is taken by Stripe when you place your order.</li>
          <li>Your contract for a purchase starts when we email your order confirmation.</li>
          <li>Credits are added to your account straight away. They can only be used in the account that bought them, cannot be transferred or resold, and have no cash value.</li>
          <li>Credits expire 12 months after purchase. We will email you at least 30 days before any credits expire.</li>
          <li>We may change prices at any time. A change never affects credits you have already bought.</li>
        </ul>

        <h2 id="cancel-and-refunds">7. Your right to cancel and refunds</h2>
        <p>
          You have 14 days from the day you buy credits to change your mind and get a full refund
          for any credits you have not used. Email{" "}
          <a href={`mailto:${COMPANY.supportEmail}`}>{COMPANY.supportEmail}</a> or use the
          cancellation option in your account. We refund to your original payment method within 14
          days of your request.
        </p>
        <p>
          When you use a credit to start a practice interview within those 14 days, you are asking
          us to supply that interview immediately. You agree that you lose the right to cancel for
          that credit once the interview starts.
        </p>
        <p>After 14 days, credits are not refundable unless something has gone wrong on our side.</p>
        <p>
          If a practice interview fails because of a fault in our service (for example the session
          will not load or cuts out), tell us within 14 days and we will return the credit to your
          account.
        </p>

        <h2 id="your-legal-rights">8. Your legal rights</h2>
        <p>
          Nothing in these terms affects your rights under the Consumer Rights Act 2015. We must
          provide the service with reasonable care and skill, and digital content must be as
          described, fit for purpose and of satisfactory quality. If it is not, you may be
          entitled to a repeat of the service or a full or partial refund. For free advice, contact
          Citizens Advice.
        </p>

        <h2 id="fair-use">9. Using {COMPANY.tradingName} fairly</h2>
        <p>You must not, and must not let anyone else:</p>
        <ul>
          <li>use {COMPANY.tradingName} for anything unlawful, harmful or abusive</li>
          <li>add a child to your account unless you are their parent or legal guardian</li>
          <li>share your account outside your household, or resell access or credits</li>
          <li>copy, scrape, record or republish our interview questions, feedback or other content, except to keep your own child's transcripts and feedback for personal use</li>
          <li>use {COMPANY.tradingName} to build or train a competing product or AI model</li>
          <li>try to break, overload, probe or get around the security of the service</li>
          <li>use automated tools to access the service</li>
        </ul>

        <h2 id="our-content">10. Our content and yours</h2>
        <p>
          We own {COMPANY.tradingName}, including the software, interview content, questions and
          brand. We give you a personal, non-transferable licence to use it for your own family's
          interview preparation while your account is open.
        </p>
        <p>
          What you and your child say in a practice remains yours. You give us permission to
          process it to run the interview, produce the transcript and feedback, and show them to
          you, as described in the <Link to="/privacy">Privacy Policy</Link>.
        </p>

        <h2 id="availability">11. Availability and changes to the service</h2>
        <p>
          We aim to keep {COMPANY.tradingName} available but cannot promise it will be
          uninterrupted or error free. We may update, improve or remove features. If a change makes
          credits you have paid for materially less useful, you can ask for a refund of your unused
          credits.
        </p>

        <h2 id="suspending-closing">12. Suspending or closing accounts</h2>
        <p>
          We may suspend or close an account that seriously or repeatedly breaks these terms, or
          where we must do so by law. Where we reasonably can, we will warn you first and give you
          a chance to put things right.
        </p>
        <p>
          If we close your account for any reason other than a serious breach, or we stop offering
          {" "}{COMPANY.tradingName}, we will refund your unused, unexpired credits.
        </p>

        <h2 id="our-responsibility">13. Our responsibility to you</h2>
        <p>
          We are responsible for loss or damage that is a foreseeable result of us breaking these
          terms or failing to use reasonable care and skill.
        </p>
        <p>
          We do not exclude or limit our liability for death or personal injury caused by our
          negligence, for fraud or fraudulent misrepresentation, or for breaching your legal rights
          as a consumer.
        </p>
        <p>Subject to that:</p>
        <ul>
          <li>we are not responsible for the outcome of any school interview or application</li>
          <li>we are not responsible for loss that was not foreseeable, or for business losses, because {COMPANY.tradingName} is for personal family use</li>
          <li>we are not responsible for delays or failures caused by events outside our reasonable control</li>
          <li>our total liability to you is limited to the amount you paid us in the 12 months before the claim arose</li>
        </ul>
        <p>
          If defective digital content that we supplied damages your device or other digital
          content, and this was caused by our failure to use reasonable care and skill, we will
          repair the damage or pay you compensation.
        </p>

        <h2 id="complaints-disputes">14. Complaints and disputes</h2>
        <p>
          If something is wrong, email{" "}
          <a href={`mailto:${COMPANY.supportEmail}`}>{COMPANY.supportEmail}</a> and we will try to
          resolve it quickly. We aim to reply within 5 working days.
        </p>
        <p>
          These terms are governed by the law of England and Wales. You can bring a claim in the
          courts of England and Wales. If you live in Scotland or Northern Ireland, you can also
          bring a claim in your local courts.
        </p>

        <h2 id="changes-to-terms">15. Changes to these terms</h2>
        <p>
          We may update these terms, for example when the law changes or we add features. For
          significant changes we will email you at least 14 days before they take effect. If you do
          not agree, you can close your account and ask for a refund of your unused credits.
        </p>

        <h2 id="general">16. General</h2>
        <p>
          If a court finds part of these terms unenforceable, the rest still apply. If we delay
          enforcing a term, we can still enforce it later. We may transfer our rights and
          obligations to another organisation, and will tell you if we do; this will not affect
          your rights. Nobody other than you and us has rights under these terms.
        </p>
      </article>
    </div>
  );
}
