import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { COMPANY } from "@/config/company";

/** Public, indexable Privacy Policy — no login required. Wording is supplied verbatim by the
 *  company's solicitor-drafted policy; only the company-identity facts are sourced from
 *  src/config/company.ts so there is one place to update them. */
export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link to="/" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>
      <article className="prose prose-sm sm:prose-base dark:prose-invert max-w-none prose-table:text-sm prose-th:text-left">
        <h1>Privacy Policy</h1>
        <p className="text-muted-foreground">Last updated: {COMPANY.privacyPolicyDate}</p>

        <p>
          {COMPANY.tradingName} keeps a written transcript and AI feedback from each practice
          interview, and does not keep audio or video recordings of your child. This policy
          explains what we collect, why, who helps us run the service, and the choices you have.
        </p>

        <h2 id="who-we-are">1. Who we are</h2>
        <p>
          {COMPANY.tradingName} (intrvue.ai) is a trading name of {COMPANY.legalName}, a company
          registered in {COMPANY.jurisdiction} with company number {COMPANY.companyNumber}. Our
          registered office is {COMPANY.registeredOffice}.
        </p>
        <p>
          {COMPANY.legalName} is the controller of the personal data described in this policy. We
          are registered with the Information Commissioner's Office (ICO) under registration
          number {COMPANY.icoRegistrationNumber}.
        </p>
        <p>For anything about privacy, email <a href={`mailto:${COMPANY.privacyEmail}`}>{COMPANY.privacyEmail}</a>.</p>

        <h2 id="for-children">2. A short version for children</h2>
        <ul>
          <li>{COMPANY.tradingName} lets you practise interviews with a computer interviewer. It is an AI, not a real person.</li>
          <li>We write down what you say in a practice so you and your parent or carer can read it afterwards. We do not keep recordings of your voice or your face.</li>
          <li>We only know your first name, your age or school year, and the schools you are practising for, because your parent or carer told us.</li>
          <li>We never sell your information and we never show you adverts.</li>
          <li>You or your parent or carer can ask us to show you what we hold, fix it, or delete it at any time.</li>
          <li>Please do not share private things in a practice, such as your address, phone number or anything about your health.</li>
        </ul>

        <h2 id="who-for">3. Who {COMPANY.tradingName} is for</h2>
        <p>
          {COMPANY.tradingName} is sold to parents and legal guardians who are aged 18 or over.
          Only a parent or guardian can create an account and add a child profile. Children
          practise inside that account and cannot sign up themselves.
        </p>
        <p>
          {COMPANY.tradingName} is designed for children preparing for 11+ school interviews,
          typically aged 9 to 11. We follow the ICO's Age Appropriate Design Code (the Children's
          Code) in how we design the service.
        </p>

        <h2 id="information-we-collect">4. The information we collect</h2>
        <table>
          <thead>
            <tr><th>Category</th><th>What it includes</th><th>Where it comes from</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>Parent account</td>
              <td>Name, email address and profile picture (if you have one) from your Google account. We do not receive or store your Google password</td>
              <td>You, through Google sign-in</td>
            </tr>
            <tr><td>Child profile</td><td>First name, age or school year, target schools</td><td>You</td></tr>
            <tr><td>Live practice audio</td><td>Your child's voice, streamed from the microphone so the AI interviewer can hear and respond</td><td>Your child, during a session</td></tr>
            <tr><td>Transcripts</td><td>A written record of what your child and the AI interviewer said</td><td>Created during a session</td></tr>
            <tr><td>Feedback and scores</td><td>AI-generated feedback on each practice interview</td><td>Created after a session</td></tr>
            <tr><td>Purchases and credits</td><td>What you bought, when, the amount, and your credit balance</td><td>You and Stripe</td></tr>
            <tr><td>Support messages</td><td>Emails and messages you send us, and our replies</td><td>You</td></tr>
            <tr><td>Technical data</td><td>IP address, browser and device type, pages used, error logs</td><td>Your device</td></tr>
            <tr><td>Referral data</td><td>The partner or affiliate link you arrived through, if any</td><td>The link you used</td></tr>
          </tbody>
        </table>
        <p>
          Live practice audio is processed only while the session is running. We do not save it,
          and we configure our providers not to save it either. We do not record video of your
          child. If the camera is not needed for a session, we do not ask for it.
        </p>
        <p>
          We do not ask for special category information such as health, religion or ethnicity. A
          child may mention something like this in an answer, and it would then appear in the
          transcript. We do not use it for anything other than showing you the transcript. You can
          delete any transcript at any time.
        </p>
        <p>We never receive or store your full card details. Stripe handles payment.</p>

        <h2 id="how-we-use-it">5. How we use it and our lawful basis</h2>
        <table>
          <thead><tr><th>Purpose</th><th>Information used</th><th>Lawful basis (UK GDPR)</th></tr></thead>
          <tbody>
            <tr><td>Create and run your account</td><td>Parent account, child profile</td><td>Performance of our contract with you</td></tr>
            <tr><td>Run practice interviews and show you transcripts and feedback</td><td>Child profile, live audio, transcripts, feedback</td><td>Legitimate interests: providing the service you asked for on your child's behalf</td></tr>
            <tr><td>Take payment and manage credits</td><td>Purchases and credits</td><td>Performance of our contract with you</td></tr>
            <tr><td>Answer questions and handle complaints</td><td>Support messages, account details</td><td>Legitimate interests and legal obligation</td></tr>
            <tr><td>Keep the service secure and fix faults</td><td>Technical data</td><td>Legitimate interests: running a safe, reliable service</td></tr>
            <tr><td>Improve interview questions and feedback quality</td><td>Aggregated or anonymised usage information</td><td>Legitimate interests</td></tr>
            <tr><td>Send you service emails (receipts, account notices)</td><td>Parent email</td><td>Performance of our contract with you</td></tr>
            <tr><td>Send you marketing emails about {COMPANY.tradingName}</td><td>Parent email</td><td>Consent, or the soft opt-in for existing customers. You can unsubscribe at any time</td></tr>
            <tr><td>Pay partners and affiliates their referral fees</td><td>Referral data, purchase record</td><td>Legitimate interests</td></tr>
            <tr><td>Keep tax and accounting records</td><td>Purchases</td><td>Legal obligation</td></tr>
          </tbody>
        </table>
        <p>
          Where we rely on legitimate interests, we have weighed them against your and your
          child's rights, giving particular weight to the fact that the service is used by
          children.
        </p>

        <h2 id="what-we-do-not-do">6. What we do not do</h2>
        <ul>
          <li>We do not sell personal data.</li>
          <li>We do not show adverts inside the product or market to children.</li>
          <li>We do not build marketing profiles of children.</li>
          <li>We do not use your child's transcripts or voice to train AI models, and our contracts with our AI providers do not allow them to either.</li>
          <li>We do not share anything with schools, tutors or admissions teams.</li>
          <li>We do not keep audio or video recordings of practice interviews.</li>
        </ul>

        <h2 id="how-the-ai-works">7. How the AI works</h2>
        <p>
          The interviewer your child sees is an AI-generated avatar, not a person. Its questions
          and the feedback afterwards are produced automatically by an AI language model.
        </p>
        <p>
          Feedback is guidance for practice only. It can be wrong or incomplete. We do not use it
          to make any decision about you or your child that has a legal or similarly significant
          effect. Sessions are not watched live by a member of our team.
        </p>

        <h2 id="who-we-share-with">8. Who we share information with</h2>
        <p>We use a small number of providers to run {COMPANY.tradingName}. Each acts on our instructions under a written data processing agreement.</p>
        <table>
          <thead><tr><th>Provider</th><th>What they do for us</th><th>What they handle</th><th>Where</th></tr></thead>
          <tbody>
            <tr><td>Supabase</td><td>Database, login and file storage</td><td>Account, child profile, transcripts, feedback, credits</td><td>{COMPANY.supabaseRegion}</td></tr>
            <tr><td>OpenAI</td><td>The language model that runs the interview and writes feedback</td><td>Session content, in text form</td><td>United States</td></tr>
            <tr><td>Anam AI Ltd</td><td>The AI avatar and real-time voice</td><td>Live audio and session content during the session</td><td>{COMPANY.anamProcessingLocations}</td></tr>
            <tr><td>Stripe</td><td>Payments</td><td>Payment details, billing email, purchase amount</td><td>United Kingdom, EEA and United States</td></tr>
            <tr><td>{COMPANY.emailProvider}</td><td>Sending account and service emails</td><td>Parent name and email</td><td>{COMPANY.emailProviderLocation}</td></tr>
          </tbody>
        </table>
        <p>
          OpenAI may keep API inputs and outputs for up to 30 days to monitor for abuse, after
          which they are deleted. Anam is set to zero data retention for {COMPANY.tradingName}, so
          it does not store session audio, video or transcripts after a session ends.
        </p>
        <p>
          You sign in to {COMPANY.tradingName} with your Google account. Google confirms who you
          are and passes us your name, email address and profile picture. We do not ask Google for
          anything else, such as your contacts, files or calendar. Google handles your sign-in
          under its own privacy policy.
        </p>
        <p>
          We may also share information with professional advisers, with a buyer if the business
          is sold or restructured, and with regulators, courts or the police where the law
          requires it.
        </p>

        <h2 id="transfers">9. Transfers outside the UK</h2>
        <p>
          Some of our providers process data outside the UK, mainly in the United States. When
          that happens we rely on UK adequacy regulations (including the UK Extension to the EU-US
          Data Privacy Framework, where the provider is certified) or on the ICO's International
          Data Transfer Agreement or Addendum. You can ask us for a copy of the safeguards that
          apply.
        </p>

        <h2 id="how-long">10. How long we keep it</h2>
        <table>
          <thead><tr><th>Information</th><th>How long we keep it</th></tr></thead>
          <tbody>
            <tr><td>Live practice audio</td><td>Not kept. Processed during the session only</td></tr>
            <tr><td>Transcripts and feedback</td><td>Until you delete them or close your account, or 12 months after your last sign-in, whichever comes first</td></tr>
            <tr><td>Child profile</td><td>Until you remove it or close your account, or 12 months after your last sign-in</td></tr>
            <tr><td>Parent account</td><td>Until you close it, or 24 months after your last sign-in</td></tr>
            <tr><td>Purchase and tax records</td><td>6 years after the end of the financial year, as the law requires</td></tr>
            <tr><td>Support messages</td><td>2 years after the conversation closes</td></tr>
            <tr><td>Technical logs</td><td>Up to 90 days</td></tr>
          </tbody>
        </table>
        <p>
          When you close your account we delete or anonymise your and your child's data within 30
          days, apart from the purchase records we must keep by law.
        </p>

        <h2 id="keeping-it-safe">11. Keeping it safe</h2>
        <p>
          Data is encrypted in transit and at rest. Access is limited to the people who need it to
          run the service. Each account can only see its own child profiles, transcripts and
          feedback. If a breach is likely to put you or your child at risk, we will tell you and
          the ICO as the law requires.
        </p>

        <h2 id="your-rights">12. Your rights</h2>
        <p>You have the right to:</p>
        <ul>
          <li>see the personal data we hold about you and your child, and get a copy</li>
          <li>have it corrected</li>
          <li>have it deleted</li>
          <li>restrict or object to how we use it</li>
          <li>receive it in a portable format</li>
          <li>withdraw consent to marketing at any time</li>
        </ul>
        <p>
          As the parent or guardian you can use these rights on your child's behalf. A child can
          also contact us directly, and we will respond in a way they can understand. You can view
          and delete transcripts and child profiles yourself in your account settings, or email{" "}
          <a href={`mailto:${COMPANY.privacyEmail}`}>{COMPANY.privacyEmail}</a>. We reply within
          one month and do not charge.
        </p>

        <h2 id="complaints">13. Complaints</h2>
        <p>
          If you are unhappy with how we have handled personal data, email{" "}
          <a href={`mailto:${COMPANY.privacyEmail}`}>{COMPANY.privacyEmail}</a> with the word
          "complaint" in the subject line. We will acknowledge it within 30 days, look into it, and
          tell you the outcome without undue delay.
        </p>
        <p>
          You can also complain to the Information Commissioner's Office at{" "}
          <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener noreferrer">ico.org.uk/make-a-complaint</a>{" "}
          or on 0303 123 1113. We would appreciate the chance to put things right first.
        </p>

        <h2 id="cookies">14. Cookies</h2>
        <p>
          {COMPANY.tradingName} uses only the cookies and local storage that are strictly
          necessary: keeping you signed in, remembering your settings, and Stripe's fraud
          prevention at checkout. We do not use advertising or analytics cookies. If that ever
          changes, we will ask for your consent first and update this policy.
        </p>

        <h2 id="changes">15. Changes to this policy</h2>
        <p>
          If we make a significant change we will email account holders and show a notice on the
          site before it takes effect. The date at the top shows when the policy was last updated.
        </p>
      </article>
    </div>
  );
}
