import type { ReactNode } from "react";

// Presentation metadata and informational documents. The enforceable terms,
// acceptable-use policy, and privacy notice are rendered from the API's
// immutable snapshots, not these original pre-versioning sections. Publish
// changes to those documents through legal-policy-release.json on the server.
export type PolicySection = {
  id: string;
  title: string;
  content: ReactNode;
};

export type PolicyDocument = {
  slug: string;
  title: string;
  eyebrow: string;
  summary: string;
  lastUpdated: string;
  sections: PolicySection[];
};

export const policies: PolicyDocument[] = [
  {
    slug: "privacy",
    title: "Privacy Policy",
    eyebrow: "Data Protection & Privacy",
    summary: "How HCHC Inc. collects, uses, shares, and protects your information within the Executive Portal.",
    lastUpdated: "September 2, 2026",
    sections: [
      {
        id: "scope",
        title: "1. Scope and Overview",
        content: (
          <>
            <p>
              This Privacy Policy applies to the collection, use, and disclosure of information within the HCHC Inc. Executive Portal ("Portal"). The Portal is a private, invitation-only environment provided to authorized executive team members and administrators.
            </p>
            <p>
              By accessing and using the Portal, you acknowledge the processing practices described in this document. This policy does not cover public-facing HCHC websites or external services not integrated directly into this authenticated environment.
            </p>
          </>
        )
      },
      {
        id: "categories",
        title: "2. Categories of Data We Collect",
        content: (
          <>
            <p>We process the following categories of data in connection with your use of the Portal:</p>
            <ul>
              <li><strong>Identity and Contact Data:</strong> Name, professional email address, title, and contact details provided during the invitation and onboarding process.</li>
              <li><strong>Professional Profile Data:</strong> Information regarding your role, departmental assignments, and organizational access levels.</li>
              <li><strong>Authentication and Security Data:</strong> Account identifiers, session and security events, and authentication status. Clerk, our identity provider, handles your password and authentication secrets; HCHC does not receive or store your password.</li>
              <li><strong>Uploaded Files and Metadata:</strong> Documents, images, and other materials you submit to the Portal, which are held in secure quarantine until administrator review, along with associated file metadata.</li>
              <li><strong>Portal Activity and Audit Records:</strong> Access-related events, profile changes, file uploads, approvals, and other administrative or operational actions performed within the Portal.</li>
              <li><strong>Scheduling and Integration Data:</strong> Scheduling links, selected class or meeting information, and booking details that you choose to provide to an integrated provider.</li>
              <li><strong>AI Assistant Inputs and Outputs:</strong> Prompts, queries, and instructions submitted to the governed department operations assistant, along with the corresponding generated responses and decision-support outputs.</li>
            </ul>
          </>
        )
      },
      {
        id: "sources",
        title: "3. Sources of Data",
        content: (
          <>
            <p>
              Data is collected directly from you when interacting with the Portal, automatically generated through your active usage and system logging, and provided by HCHC administrators who provision your access and update organizational profiles.
            </p>
          </>
        )
      },
      {
        id: "purposes",
        title: "4. Purposes and Legal Bases for Processing",
        content: (
          <>
            <p>
              We process your information to provide secure access to the Portal, facilitate executive operations, maintain strict audit trails for compliance, improve internal communication, and protect against unauthorized access.
            </p>
            <p>
              Where applicable under relevant privacy frameworks, our processing is based on legitimate business interests, the performance of contractual obligations, and compliance with our legal and regulatory duties.
            </p>
          </>
        )
      },
      {
        id: "sharing",
        title: "5. Data Sharing and Third-Party Subprocessors",
        content: (
          <>
            <p>
              We do not sell your personal data. We share information only with trusted, authorized service providers necessary to operate the Portal, including:
            </p>
            <ul>
              <li><strong>Authentication:</strong> Clerk (identity management and secure login).</li>
              <li><strong>Infrastructure:</strong> Secure cloud hosting, database, and object storage providers.</li>
              <li><strong>Communications:</strong> Resend (transactional email delivery).</li>
              <li><strong>Productivity:</strong> Google Drive and Sheets (document and structured data integration).</li>
              <li><strong>Scheduling:</strong> Calendly (coordination of meetings and training).</li>
              <li><strong>Media:</strong> YouTube (embedded video content delivery).</li>
              <li><strong>Internal:</strong> Authorized internal HCHC administrators for operational oversight.</li>
            </ul>
          </>
        )
      },
      {
        id: "retention",
        title: "6. Data Retention Principles",
        content: (
          <>
            <p>
              Data is retained only as long as reasonably necessary to fulfill the operational, legal, and compliance purposes for which it was collected. Specific retention periods are determined by HCHC's internal data governance policies and applicable legal obligations, prioritizing data minimization. We do not commit to specific universal retention periods as they vary by data category and jurisdiction.
            </p>
          </>
        )
      },
      {
        id: "security",
        title: "7. Data Security Measures",
        content: (
          <>
            <p>
              We use reasonable technical and organizational safeguards designed to protect your information. These include HTTPS for data in transit, role-based access controls, private storage and automated quarantine of uploaded files pending administrative review, provider security controls, and audit logging of consequential actions. Security features and provider controls may change as the Portal evolves.
            </p>
            <p>
              However, no digital system can guarantee absolute security. You are responsible for protecting your credentials and utilizing secure networks when accessing the Portal.
            </p>
          </>
        )
      },
      {
        id: "rights",
        title: "8. Individual Rights and Requests",
        content: (
          <>
            <p>
              Depending on your jurisdiction, you may have rights to access, correct, delete, or restrict the processing of your personal information. To submit such requests, please use the contact information provided at the end of this policy. We will review and respond to authenticated requests in accordance with applicable law.
            </p>
          </>
        )
      },
      {
        id: "jurisdiction-rights",
        title: "9. U.S. State and Other Jurisdiction Rights",
        content: (
          <>
            <p>
              Residents of certain U.S. states or other international jurisdictions may have specific statutory rights regarding their personal data (such as rights under the CCPA/CPRA, VCDPA, CPA, etc.). We are committed to complying with applicable regional privacy laws regarding data access, transparency, and the processing of personal data.
            </p>
          </>
        )
      },
      {
        id: "children",
        title: "10. Children's Privacy",
        content: (
          <>
            <p>
              The Portal is strictly designed for professional, adult use. We do not knowingly collect, solicit, or maintain personal information from individuals under the age of 18.
            </p>
          </>
        )
      },
      {
        id: "international-transfers",
        title: "11. International Data Transfers",
        content: (
          <>
            <p>
              Information may be processed, stored, and transferred to jurisdictions outside your home country where HCHC or its service providers operate. Where a law requires transfer safeguards, HCHC will evaluate and use an appropriate mechanism for the transfer. Contact us for current information about applicable safeguards.
            </p>
          </>
        )
      },
      {
        id: "breach",
        title: "12. Breach Notification",
        content: (
          <>
            <p>
              In the event of a confirmed data security incident that materially compromises the confidentiality or integrity of your personal data, we will notify you and relevant regulatory authorities in accordance with our incident response procedures and applicable legal requirements.
            </p>
          </>
        )
      },
      {
        id: "no-sale",
        title: "13. No Sale or Targeted Advertising",
        content: (
          <>
            <p>
              We do not sell your personal data. Furthermore, we do not share your information with third parties for the purposes of cross-context behavioral advertising or targeted marketing.
            </p>
          </>
        )
      },
      {
        id: "prohibited-data",
        title: "14. Prohibited Data Uploads (Warning)",
        content: (
          <>
            <div className="rounded border-l-4 border-destructive bg-destructive/10 p-5 my-6">
              <strong className="block text-destructive mb-2">CRITICAL WARNING: Regulated Data</strong>
              <p className="text-sm m-0">
                Users must not upload, transmit, or store highly regulated data within this Portal unless HCHC has separately authorized a specific, compliant workflow. This Portal is <strong>not</strong> certified by default for HIPAA or GDPR compliance.
              </p>
              <p className="text-sm mt-3 mb-0">
                <strong>Prohibited data includes:</strong> Patient Health Information (PHI), patient records, payment card information (PCI), bank account details, state or federal tax IDs, Social Security Numbers (SSNs), unencrypted passwords, API keys, and similarly sensitive categories.
              </p>
            </div>
          </>
        )
      }
    ]
  },
  {
    slug: "terms",
    title: "Terms of Use",
    eyebrow: "Access & Governance",
    summary: "The rules and legal agreements governing your access to the HCHC Executive Portal.",
    lastUpdated: "September 2, 2026",
    sections: [
      {
        id: "eligibility",
        title: "1. Eligibility and Invitation-Only Access",
        content: (
          <>
            <p>
              Access to the Portal is strictly by invitation only and is limited to authorized HCHC executive team members, verified partners, and designated administrators. By accepting an invitation and authenticating, you represent that you are authorized to act on behalf of HCHC in utilizing these systems.
            </p>
          </>
        )
      },
      {
        id: "security",
        title: "2. Account Security and Credentials",
        content: (
          <>
            <p>
              You are entirely responsible for maintaining the confidentiality of your authentication credentials. You must immediately notify administrators of any suspected compromise, unauthorized access, or loss of your authenticated device. Account sharing, including delegating access to assistants without formal provisioning, is strictly prohibited.
            </p>
          </>
        )
      },
      {
        id: "confidentiality",
        title: "3. Confidential and Proprietary Information",
        content: (
          <>
            <p>
              All information, documentation, communications, and data accessed through the Portal is considered confidential and proprietary to HCHC Inc. You may only use this information for authorized HCHC business purposes. You agree not to distribute, publish, or otherwise disclose Portal contents to unauthorized external parties.
            </p>
          </>
        )
      },
      {
        id: "acceptable-use",
        title: "4. Acceptable Use of the Portal",
        content: (
          <>
            <p>
              You agree to use the Portal in a lawful, professional manner. You will not attempt to bypass security controls, disrupt service operations, test system vulnerabilities without explicit authorization, or engage in any activity that compromises the integrity or availability of the platform.
            </p>
          </>
        )
      },
      {
        id: "uploads",
        title: "5. Uploads, Permissions, and Content Quarantine",
        content: (
          <>
            <p>
              By uploading documents to the Portal, you grant HCHC the necessary rights to store, review, and process those files. All uploads are subject to an initial security quarantine and require explicit administrator approval before they achieve broader visibility within the Portal. HCHC reserves the right to reject, delete, or permanently quarantine any upload that violates our policies or poses a security risk.
            </p>
          </>
        )
      },
      {
        id: "ai-assistant",
        title: "6. AI Assistant Limitations and Human Review",
        content: (
          <>
            <p>
              The governed department operations assistant ("AI Assistant") provides decision-support and workflow automation based on provided inputs. 
            </p>
            <p>
              <strong>Disclaimer:</strong> The AI Assistant's outputs do not constitute professional, legal, medical, or financial advice. The models may occasionally generate inaccurate or incomplete information. All consequential actions, communications, or strategic decisions based on AI-generated insights require independent human review and verification.
            </p>
          </>
        )
      },
      {
        id: "third-party",
        title: "7. Third-Party Services and Integrations",
        content: (
          <>
            <p>
              The Portal integrates with external third-party services to provide complete functionality (e.g., Clerk, Resend, Google, Calendly). Your interactions with these services via the Portal are subject to their respective terms and uptime capabilities. HCHC is not responsible for outages or disruptions caused by these underlying infrastructure providers.
            </p>
          </>
        )
      },
      {
        id: "termination",
        title: "8. Suspension and Termination",
        content: (
          <>
            <p>
              HCHC reserves the right to suspend or permanently terminate your access to the Portal at any time, without prior notice or liability, for security reasons, violation of these Terms, or changes in your employment, contract, or authorization status.
            </p>
          </>
        )
      },
      {
        id: "disclaimers",
        title: "9. Disclaimers of Warranties",
        content: (
          <>
            <p>
              THE PORTAL AND ALL ASSOCIATED CONTENT ARE PROVIDED ON AN "AS IS" AND "AS AVAILABLE" BASIS, WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED. HCHC EXPLICITLY DISCLAIMS ANY WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE PORTAL WILL BE UNINTERRUPTED, ERROR-FREE, OR COMPLETELY SECURE.
            </p>
          </>
        )
      },
      {
        id: "liability",
        title: "10. Limitation of Liability and Indemnity",
        content: (
          <>
            <p>
              To the maximum extent permitted by applicable law, HCHC, its officers, directors, and administrators shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of, or inability to use, the Portal. You agree to indemnify, defend, and hold harmless HCHC from any claims, losses, or damages resulting from your violation of these Terms or your unauthorized disclosure of data.
            </p>
          </>
        )
      },
      {
        id: "governing-law",
        title: "11. Governing Law and Dispute Resolution",
        content: (
          <>
            <p>
              These Terms shall be governed by and construed in accordance with the laws of the jurisdiction in which HCHC Inc. is principally organized, without regard to its conflict of law provisions. Any legal actions or proceedings related to the Portal shall be brought exclusively in the applicable courts of that jurisdiction.
            </p>
          </>
        )
      },
      {
        id: "modifications",
        title: "12. Modifications to Terms",
        content: (
          <>
            <p>
              HCHC reserves the right to update or modify these Terms at any time to reflect operational or legal changes. Continued use of the Portal following the posting of modifications constitutes your acceptance of the updated Terms.
            </p>
          </>
        )
      },
      {
        id: "contact",
        title: "13. Contact Information",
        content: (
          <>
            <p>
              For legal inquiries, notices regarding these Terms, or to report a violation, please contact HCHC administration at:
              <br />
              <a href="mailto:hchcusa@gmail.com" className="inline-flex items-center gap-1 font-medium text-primary hover:underline mt-2">
                hchcusa@gmail.com
              </a>
            </p>
          </>
        )
      }
    ]
  },
  {
    slug: "acceptable-use",
    title: "Acceptable Use & Confidentiality",
    eyebrow: "Operational Security",
    summary: "Standards of conduct, data handling, and confidentiality requirements for portal users.",
    lastUpdated: "September 2, 2026",
    sections: [
      {
        id: "authorized-access",
        title: "1. Authorized Access and Least Privilege",
        content: (
          <>
            <p>
              Access to Portal resources is granted strictly based on the principle of least privilege. You are authorized to access only the data, features, and departmental areas necessary to perform your specific executive functions. Browsing or attempting to access restricted organizational data outside your purview is a violation of this policy.
            </p>
          </>
        )
      },
      {
        id: "credential-protection",
        title: "2. Credential Protection and No Sharing",
        content: (
          <>
            <p>
              You must protect your access credentials at all times. Sharing accounts, passwords, or multi-factor authentication devices with colleagues, subordinates, third-party contractors, or automated systems is fundamentally prohibited. Every individual requiring access must be provisioned their own distinct account.
            </p>
          </>
        )
      },
      {
        id: "prohibited-actions",
        title: "3. Prohibited Actions",
        content: (
          <>
            <p>Users are expressly prohibited from engaging in the following activities:</p>
            <ul>
              <li>Utilizing automated scraping, crawling, or bulk-extraction tools to download Portal data.</li>
              <li>Attempting to bypass approval workflows, quarantine systems, or access controls.</li>
              <li>Uploading malicious payloads, malware, corrupted files, or destructive code.</li>
              <li>Reverse engineering Portal integrations or probing APIs for vulnerabilities.</li>
              <li>Using the Portal to transmit harassing, discriminatory, or unlawful communications.</li>
            </ul>
          </>
        )
      },
      {
        id: "regulated-data",
        title: "4. Restriction on Regulated Data",
        content: (
          <>
            <p>
              Do not transmit sensitive, highly regulated information through the Portal. This explicitly includes Patient Health Information (PHI), patient medical records, payment card data, and government-issued identification numbers. The Portal serves as an executive operations workspace, not a certified system of record for patient or core financial data.
            </p>
          </>
        )
      },
      {
        id: "incident-reporting",
        title: "5. Incident Reporting Obligations",
        content: (
          <>
            <p>
              You must immediately report any suspected security incidents, unauthorized access, unintended data exposure, or anomalous system behavior to HCHC administrators. Timely reporting is critical to mitigating potential operational or security impacts.
            </p>
          </>
        )
      },
      {
        id: "survival",
        title: "6. Survival of Confidentiality Obligations",
        content: (
          <>
            <p>
              Your obligation to protect confidential information, strategic plans, and communications accessed within the Portal survives the termination of your access rights or separation from HCHC, subject to applicable law and any written HCHC agreement.
            </p>
          </>
        )
      },
      {
        id: "return-deletion",
        title: "7. Return and Deletion of Information",
        content: (
          <>
            <p>
              Upon the termination of your authorization or at the request of HCHC administrators, you must promptly return or securely delete any Portal data downloaded, exported, or cached on your personal or unmanaged devices, subject to any prevailing legal retention holds.
            </p>
          </>
        )
      },
      {
        id: "human-gates",
        title: "8. Human Approval Gates and Consequential Actions",
        content: (
          <>
            <p>
              Certain consequential actions initiated within the Portal—particularly those involving the AI Assistant processing document analysis, bulk communications, or policy alterations—are designed to require manual approval gates. You must not attempt to circumvent these required human reviews. Executive oversight is mandatory for operational execution.
            </p>
          </>
        )
      }
    ]
  },
  {
    slug: "cookies",
    title: "Cookies & Tracking",
    eyebrow: "Transparency",
    summary: "Information about local storage, session management, and third-party trackers.",
    lastUpdated: "September 2, 2026",
    sections: [
      {
        id: "purpose",
        title: "1. Purpose of Cookies and Tracking",
        content: (
          <>
            <p>
              The Portal utilizes cookies and similar local storage technologies exclusively to maintain robust security, manage active user sessions, and remember your interface preferences across visits.
            </p>
          </>
        )
      },
      {
        id: "essential",
        title: "2. Essential and Operational Cookies",
        content: (
          <>
            <p>
              We rely on our authentication provider, Clerk, to set essential operational cookies and use browser storage required for identity verification and session persistence. The Portal may also set a first-party preference cookie, such as a sidebar state preference. The Portal cannot function securely without essential authentication mechanisms.
            </p>
          </>
        )
      },
      {
        id: "third-party",
        title: "3. Third-Party Services and Embeds",
        content: (
          <>
            <p>
              We utilize YouTube's privacy-enhanced mode (no-cookie embeds) where possible for executive video briefings. However, interacting with embedded third-party components (such as Calendly scheduling modules) may involve direct requests to those services. These third parties may set their own operational cookies in accordance with their respective privacy policies.
            </p>
          </>
        )
      },
      {
        id: "no-advertising",
        title: "4. No Advertising or Behavioral Profiling",
        content: (
          <>
            <p>
              We do not deploy advertising trackers, tracking pixels, or cross-site behavioral profiling scripts within this environment. The Portal is a private workspace, and no user activity data is currently intended to be sold, monetized, or shared for marketing purposes.
            </p>
          </>
        )
      },
      {
        id: "preferences",
        title: "5. Managing Cookie Preferences and Browser Controls",
        content: (
          <>
            <p>
              You can control or delete cookies through your web browser's settings. However, please note that blocking or clearing essential cookies (such as those issued by Clerk) will break your active session and prevent you from logging into or navigating the Portal.
            </p>
          </>
        )
      },
      {
        id: "future",
        title: "6. Future Modifications",
        content: (
          <>
            <p>
              If we integrate new analytics, telemetry, or operational tracking tools to improve the Portal's performance and reliability in the future, we will update this policy accordingly and provide applicable preference controls where legally required.
            </p>
          </>
        )
      }
    ]
  },
  {
    slug: "accessibility",
    title: "Accessibility Statement",
    eyebrow: "Inclusion",
    summary: "Our commitment to providing an accessible portal experience for all authorized users.",
    lastUpdated: "September 2, 2026",
    sections: [
      {
        id: "commitment",
        title: "1. Commitment to Accessibility",
        content: (
          <>
            <p>
              HCHC Inc. is committed to ensuring digital accessibility for all authorized users of the Executive Portal. We strive to provide an inclusive, barrier-free operational workspace that empowers our entire executive team and staff to perform their duties efficiently.
            </p>
          </>
        )
      },
      {
        id: "baseline",
        title: "2. Current Accessibility Baseline",
        content: (
          <>
            <p>
              We are actively working to align the Portal's user interface with the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA standards. Key focus areas in our ongoing development include:
            </p>
            <ul>
              <li>Ensuring comprehensive keyboard navigability across core features.</li>
              <li>Maintaining appropriate color contrast ratios for readability.</li>
              <li>Utilizing semantic document structures to support screen readers and assistive technologies.</li>
            </ul>
          </>
        )
      },
      {
        id: "reporting",
        title: "3. Reporting Accessibility Barriers",
        content: (
          <>
            <p>
              Your feedback is crucial to our ongoing improvements. If you encounter any accessibility barriers, experience difficulty using any aspect of the Portal, or require specific accommodations to utilize the system effectively, please contact us immediately at:
              <br />
              <a href="mailto:hchcusa@gmail.com" className="inline-flex items-center gap-1 font-medium text-primary hover:underline mt-2">
                hchcusa@gmail.com
              </a>
            </p>
          </>
        )
      },
      {
        id: "response",
        title: "4. Response and Remediation Process",
        content: (
          <>
            <p>
              We will acknowledge your accessibility report promptly. Our engineering and administrative teams will collaborate with you to provide an accessible alternative where possible and work to resolve the underlying technical barrier within a reasonable operational timeframe.
            </p>
          </>
        )
      },
      {
        id: "limitations",
        title: "5. Limitations of Third-Party Embedded Services",
        content: (
          <>
            <p>
              While we strive for comprehensive accessibility throughout the core Portal interface, certain third-party embedded integrations (such as external calendaring widgets, document viewers, or specific media players) may not fully conform to our internal accessibility standards. We are limited in our ability to directly modify the code of these external services, but we consider accessibility compliance when evaluating third-party vendors.
            </p>
          </>
        )
      }
    ]
  }
];
