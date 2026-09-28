export type DirectoryCategory =
  | "business"
  | "municipal"
  | "food"
  | "tax"
  | "identity"
  | "vehicle"
  | "property"
  | "labour"
  | "company"
  | "health"
  | "education"
  | "police"
  | "utilities"
  | "central";

export type DirectoryEntry = {
  category: DirectoryCategory;
  title: string;
  url: string;
  description: string;
};

/**
 * Official government portals, grouped by category, shown in the Resources page's
 * full directory section. Every URL was confirmed via live search, not recalled
 * from memory. Entries already covered by the page's featured Quick Access /
 * Useful Resources sections (MAITRI, MCGM, Udyam, FoSCoS) are not repeated here.
 */
export const RESOURCE_DIRECTORY: DirectoryEntry[] = [
  // Business & MSME
  {
    category: "business",
    title: "Ministry of MSME",
    url: "https://www.msme.gov.in/",
    description: "Central ministry overseeing MSME policy, schemes and support.",
  },
  {
    category: "business",
    title: "GST Registration",
    url: "https://reg.gst.gov.in/registration/",
    description: "Apply for a new GST registration online.",
  },
  {
    category: "business",
    title: "GST Portal",
    url: "https://www.gst.gov.in/",
    description: "File GST returns, pay tax and generate e-way bills.",
  },
  {
    category: "business",
    title: "Startup India",
    url: "https://www.startupindia.gov.in/",
    description: "Register and get DPIIT recognition for a startup, and access government benefits.",
  },

  // Company & Startup
  {
    category: "company",
    title: "MCA21 (Ministry of Corporate Affairs)",
    url: "https://www.mca.gov.in/content/mca/global/en/home.html",
    description: "Incorporate a company, file annual returns and access company records.",
  },
  {
    category: "company",
    title: "Government e-Marketplace (GeM)",
    url: "https://gem.gov.in/",
    description: "Register as a seller or buyer for government procurement.",
  },
  {
    category: "company",
    title: "IP India",
    url: "https://ipindia.gov.in/",
    description: "File and track patent, trademark, design and geographical-indication applications.",
  },
  {
    category: "company",
    title: "IP India Trademark e-Filing",
    url: "https://ipindiaonline.gov.in/trademarkefiling/user/frmLoginNew.aspx",
    description: "Submit and manage trademark e-filings online.",
  },

  // Municipal & Civic
  {
    category: "municipal",
    title: "BMC Property Tax",
    url: "https://ptaxportal.mcgm.gov.in/",
    description: "Pay Mumbai property tax and view dues or receipts online.",
  },
  {
    category: "municipal",
    title: "Aaple Sarkar (Maharashtra RTS)",
    url: "https://aaplesarkar.mahaonline.gov.in/en",
    description: "Apply online for Maharashtra government certificates and services under the Right to Public Services Act.",
  },
  {
    category: "municipal",
    title: "Pune Municipal Corporation",
    url: "https://pmc.gov.in/landing/mar.html",
    description: "Access Pune civic services, property tax and citizen facilities.",
  },
  {
    category: "municipal",
    title: "Nagpur Municipal Corporation",
    url: "https://www.nmcnagpur.gov.in/",
    description: "Access Nagpur civic services including water supply, roads and sanitation.",
  },

  // Property & Land Records
  {
    category: "property",
    title: "Mahabhumi Land Records Portal",
    url: "https://mahabhumi.gov.in/Mahabhumilink/",
    description: "Look up 7/12 extracts, 8A extracts and property cards for land in Maharashtra.",
  },
  {
    category: "property",
    title: "IGR Maharashtra (Registration & Stamps)",
    url: "https://igrmaharashtra.gov.in/Home",
    description: "Register property documents and pay stamp duty online in Maharashtra.",
  },
  {
    category: "property",
    title: "IGR Maharashtra Document Search",
    url: "https://freesearchigrservice.maharashtra.gov.in/",
    description: "Search and verify earlier registered property documents.",
  },
  {
    category: "property",
    title: "MahaRERA",
    url: "https://maharera.maharashtra.gov.in/",
    description: "Check builder or project registration and file real-estate complaints in Maharashtra.",
  },

  // Taxation
  {
    category: "tax",
    title: "Income Tax e-Filing",
    url: "https://eportal.incometax.gov.in/",
    description: "File income tax returns and manage PAN/TAN services online.",
  },
  {
    category: "tax",
    title: "TRACES (TDS)",
    url: "https://traces.tdscpc.gov.in/",
    description: "Reconcile and correct TDS/TCS statements as a deductor or taxpayer.",
  },
  {
    category: "tax",
    title: "Maharashtra GST (MahaGST)",
    url: "https://www.mahagst.gov.in/en",
    description: "State GST, VAT and Professional Tax services for Maharashtra taxpayers.",
  },
  {
    category: "tax",
    title: "Maharashtra Profession Tax Forms",
    url: "https://www.mahagst.gov.in/en/profession-tax-forms",
    description: "Register and file under Maharashtra's Profession Tax Act (PTEC/PTRC).",
  },

  // Identity & Documents
  {
    category: "identity",
    title: "UIDAI (Aadhaar)",
    url: "https://uidai.gov.in/en",
    description: "Apply for Aadhaar, update details or check enrolment status.",
  },
  {
    category: "identity",
    title: "PAN Card (Protean/NSDL)",
    url: "https://www.onlineservices.nsdl.com/paam/endUserRegisterContact.html",
    description: "Apply for a new PAN card or changes to an existing one.",
  },
  {
    category: "identity",
    title: "DigiLocker",
    url: "https://www.digilocker.gov.in/",
    description: "Store and share verified digital copies of official documents.",
  },
  {
    category: "identity",
    title: "Passport Seva",
    url: "https://www.passportindia.gov.in/psp",
    description: "Apply for a new passport, renewal or related passport services.",
  },
  {
    category: "identity",
    title: "Voter Services Portal (ECI)",
    url: "https://voters.eci.gov.in/",
    description: "Register for a voter ID, update details or download your e-EPIC.",
  },

  // Vehicle & Transport
  {
    category: "vehicle",
    title: "Parivahan Sewa",
    url: "https://parivahan.gov.in/",
    description: "Vehicle registration, driving licence and related transport services.",
  },
  {
    category: "vehicle",
    title: "Sarathi Parivahan",
    url: "https://sarathi.parivahan.gov.in/",
    description: "Apply for or renew a driving licence, learner's licence or international driving permit.",
  },

  // Labour & Employment
  {
    category: "labour",
    title: "Shram Suvidha Portal",
    url: "https://shramsuvidha.gov.in/home",
    description: "Unified compliance portal for labour law registrations and returns.",
  },
  {
    category: "labour",
    title: "EPFO",
    url: "https://www.epfo.gov.in/",
    description: "Manage provident fund accounts, claims and UAN services.",
  },
  {
    category: "labour",
    title: "ESIC",
    url: "https://esic.gov.in/",
    description: "Access employee state insurance registration, benefits and services.",
  },
  {
    category: "labour",
    title: "e-Shram",
    url: "https://eshram.gov.in/e-shram-portal",
    description: "Register unorganised workers for a national database and social security access.",
  },

  // Health
  {
    category: "health",
    title: "Ministry of Health & Family Welfare",
    url: "https://main.mohfw.gov.in/",
    description: "Central ministry portal for national health programmes and initiatives.",
  },
  {
    category: "health",
    title: "Ayushman Arogya Mandir",
    url: "https://ab-hwc.nhp.gov.in/",
    description: "Information and services under the Ayushman Bharat health and wellness scheme.",
  },
  {
    category: "health",
    title: "National Health Authority",
    url: "https://nha.gov.in/",
    description: "Apex body implementing the Ayushman Bharat PM-JAY health insurance scheme.",
  },
  {
    category: "health",
    title: "Ayushman Bharat PM-JAY",
    url: "https://pmjay.gov.in/",
    description: "Check eligibility and benefits under the PM-JAY health insurance scheme.",
  },
  {
    category: "health",
    title: "PM-JAY Beneficiary Portal",
    url: "https://beneficiary.nha.gov.in/",
    description: "Register and check your Ayushman Bharat beneficiary status.",
  },

  // Education
  {
    category: "education",
    title: "National Scholarship Portal",
    url: "https://scholarships.gov.in/",
    description: "Apply for central and state government scholarships in one place.",
  },
  {
    category: "education",
    title: "Directorate of Technical Education, Maharashtra",
    url: "https://dte.maharashtra.gov.in/",
    description: "Maharashtra technical education admissions, scholarships and circulars.",
  },
  {
    category: "education",
    title: "UGC",
    url: "https://www.ugc.gov.in/",
    description: "Regulator coordinating standards for university-level higher education.",
  },
  {
    category: "education",
    title: "AICTE",
    url: "https://www.aicte-india.org/",
    description: "Regulator approving and overseeing technical education institutions.",
  },

  // Police & Legal Aid
  {
    category: "police",
    title: "Maharashtra Cyber",
    url: "https://mhcyber.gov.in/",
    description: "Report cybercrime and get cybersecurity advisories for Maharashtra.",
  },
  {
    category: "police",
    title: "National Cyber Crime Reporting Portal",
    url: "https://cybercrime.gov.in/Webform/Accept.aspx",
    description: "File an online complaint about any cyber crime.",
  },

  // Utilities
  {
    category: "utilities",
    title: "MahaDiscom (MSEDCL)",
    url: "https://www.mahadiscom.in/en/home/",
    description: "View and pay Maharashtra electricity bills, and register complaints.",
  },
  {
    category: "utilities",
    title: "Maharashtra Jeevan Pradhikaran",
    url: "https://mjp.maharashtra.gov.in/water-bill-payment/",
    description: "View and pay Maharashtra water supply bills online.",
  },

  // Food Safety
  {
    category: "food",
    title: "FDA Maharashtra",
    url: "https://fda.maharashtra.gov.in/",
    description: "State regulator for food safety, drug licensing and cosmetics compliance.",
  },
  {
    category: "food",
    title: "FDA Maharashtra Food Licensing",
    url: "https://fda.maharashtra.gov.in/food-licensing/",
    description: "Apply for state-level food business licences and registrations.",
  },

  // Central Government
  {
    category: "central",
    title: "UMANG",
    url: "https://web.umang.gov.in/landing/department/mygov.html",
    description: "Access 200+ central, state and local government services from one app.",
  },
  {
    category: "central",
    title: "MyGov",
    url: "https://www.mygov.in/",
    description: "Participate in citizen engagement initiatives and government campaigns.",
  },
  {
    category: "central",
    title: "RTI Online",
    url: "https://rtionline.gov.in/",
    description: "File a Right to Information request or first appeal online.",
  },
  {
    category: "central",
    title: "PM-KISAN",
    url: "https://pmkisan.gov.in/",
    description: "Check registration status and instalment payments under PM-KISAN.",
  },
  {
    category: "central",
    title: "Jan Aushadhi",
    url: "https://janaushadhi.gov.in/",
    description: "Find Jan Aushadhi stores selling affordable generic medicines.",
  },
];
