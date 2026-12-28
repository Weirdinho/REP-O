/**
 * Privacy Policy and Terms of Service text, shared by the website, web app and native app.
 *
 * IMPORTANT: this is an initial document written from how REPWISE actually works today. It has not been
 * reviewed by a lawyer and makes no compliance claims. Have it reviewed (including the governing-law,
 * liability, refund and retention wording) before relying on it. When product behaviour changes,
 * change this file and bump LEGAL_LAST_UPDATED.
 */

export const LEGAL_LAST_UPDATED = '2026-12-27';

export interface LegalSection {
  id: string;
  title: string;
  /** Paragraphs. */
  body?: string[];
  /** Bullet points shown after the paragraphs. */
  bullets?: string[];
}

export interface LegalDocument {
  slug: 'privacy' | 'terms';
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const PRIVACY_POLICY: LegalDocument = {
  slug: 'privacy',
  title: 'Privacy Policy',
  intro:
    'This policy explains what REPWISE collects, why, who it is shared with, how long it is kept, and how you can export or delete it. REPWISE is a strength-training and fitness companion. We try to collect only what the features you use need.',
  sections: [
    {
      id: 'collect',
      title: 'What we collect',
      body: ['Information you give us, and information created as you use the app:'],
      bullets: [
        'Account: name, email address, a hashed password (we never store your password itself), or your Google account identifier if you sign in with Google.',
        'Profile: age, height, weight, experience level, goal, training location and equipment, days per week, target muscles, and any limitations or injuries you choose to type in.',
        'Training: workouts and plans you create, logged sets, reps, weights, effort ratings, personal records, readiness check-ins, and the training recommendations REPWISE generates for you.',
        'Body measurements you record, such as weight, waist or body-fat percentage.',
        'Nutrition: food and water logs, calorie and macro goals, saved meals, food preferences, allergies and diets you select, and products you scan by barcode or photograph, and a count of photo recognitions used per day (to limit cost).',
        'Cardio: activity type, time, distance, calories and notes. If you use GPS tracking, your phone uses location during the session to measure distance; REPWISE stores the resulting distance and time, not a map of your route.',
        'AI Coach conversations: the messages you send and the replies.',
        'Workout share links you choose to create: a random link to one workout, stored as a hash, which expires after 30 days and can be turned off at any time. The page shows the exercises, sets and weights, and your first name only if you choose that.',
        'Workout feedback you choose to give after a session: effort rating, areas of discomfort you select, and an optional private note. The note is never sent to the AI.',
        'Community, if you opt in: the display name and handle you choose, friends you add, challenges you join and your progress in them.',
        'Notifications, your preferences for them (including quiet hours and whether you want the weekly summary email), and, if you allow push notifications, a push token that identifies your phone to Apple or Google plus a short history of which pushes were sent or held back.',
        'Payments: that a payment was made, its amount, currency, plan and the provider reference. We do not receive or store your card number.',
        'Technical: a sign-in cookie or token, when you last used the app, and data saved on your own device so unfinished workouts and offline saves are not lost.',
      ],
    },
    {
      id: 'use',
      title: 'How we use it',
      bullets: [
        'To run your account and provide the features you use: logging workouts, progress charts, the muscle map, recommendations, nutrition tools and reminders.',
        'To calculate progression suggestions and readiness from your own history.',
        'To process subscriptions and keep your plan status correct.',
        'To send emails and notifications you need (security, password reset, payment receipts) and, only where you allow it, reminders, a weekly summary email and occasional gentle check-ins if you have been away. Outside billing and account notices we send at most one push a day and three a week, and none during your quiet hours. Weekly summary emails are off until you turn them on and every one has an unsubscribe link.',
        'To keep the service secure and fix errors.',
      ],
      body: ['We do not sell your personal information and we do not use it for third-party advertising.'],
    },
    {
      id: 'health',
      title: 'Fitness and health information',
      body: [
        'Training, body-measurement, nutrition, allergy and limitation data can reveal things about your health. We treat it as sensitive: it is used to provide the features above, is not shown to other users, and is not sent to analytics. Only information you choose to share through community features (display name, handle and challenge progress) is visible to others.',
        'Step counts from Apple Health or Android Health Connect: if you choose to connect, the REPWISE phone app reads your daily step totals (read-only, nothing else) and sends those daily totals to our servers to show your progress and to verify step challenges and rewards. This is optional and off by default. We do not use this data for advertising, do not sell it, do not share it with other users, leaderboards or friends, and do not use it to train AI models. You can turn it off in the Steps screen at any time, which stops syncing and deletes the step data we stored, and you can revoke access in Apple Health or Health Connect. Our use of information received from Health Connect adheres to the Google Play Health Connect permissions policy, including its Limited Use requirements.',
        'REPWISE provides general fitness information. It is not medical advice.',
      ],
    },
    {
      id: 'ai',
      title: 'How AI features use your information',
      body: [
        'When you use the AI Coach or ask REPWISE to explain a recommendation, we send your message together with a summary of relevant training and nutrition data (for example weekly volume, recent lifts, your effort ratings and the areas of discomfort you selected, goal and equipment) to Google’s Gemini service so it can answer. We do not send your name or email address. Recommendations, volumes and progression numbers are calculated by REPWISE from your records; the AI is used to explain and discuss them.',
        'AI answers can be wrong. Treat them as suggestions, and speak to a qualified professional about injuries, medical conditions, pregnancy or eating disorders. Google’s own terms govern how it handles data it receives.',
      ],
    },
    {
      id: 'sharing',
      title: 'Who we share it with',
      body: ['We use service providers who process data on our behalf. We share only what each one needs:'],
      bullets: [
        'Hosting and database providers, which store and run the service.',
        'Google, for Sign in with Google and for the Gemini AI features. When you photograph a food, package or meal for recognition, the photo is sent to Google for that one request. REPWISE does not keep the photo; only the text and numbers read from it are cached for a day.',
        'Stripe (card payments in US dollars) and Paystack (payments in Nigerian naira), which process payments under their own terms and privacy policies.',
        'An email delivery service, to send the emails described above.',
        'Open Food Facts and, if configured, the US Department of Agriculture FoodData Central, which receive a product barcode number or product name when you scan or photograph a food item.',
        'Push-notification services run by Expo, Apple and Google, if you allow notifications on your phone. They receive the notification text and your push token to deliver it.',
        'Authorities or advisers where the law requires it or to protect rights and safety.',
      ],
    },
    {
      id: 'analytics',
      title: 'Analytics and tracking',
      body: [
        'REPWISE does not currently use third-party product analytics, advertising trackers or third-party error-monitoring services. The server keeps ordinary operational logs (for example that a request failed) so problems can be found and fixed, and these are kept as briefly as practical.',
        'If this changes, this policy will be updated first and, where the law or your device settings require it, you will be asked before anything is collected.',
      ],
    },
    {
      id: 'payments',
      title: 'Payment processing',
      body: [
        'Payments are handled by Stripe or Paystack on their own checkout pages. REPWISE receives confirmation of the payment and its reference. See the Terms for how subscription periods work.',
      ],
    },
    {
      id: 'retention',
      title: 'How long we keep it',
      bullets: [
        'Account and fitness data is kept while your account exists.',
        'When you delete your account, your profile, workouts, plans, nutrition, measurements, cardio, AI conversations, favourites, notification data, badges, community profile and friend links are deleted. Sign-in sessions stop working immediately.',
        'Payment records are kept without your name, so they no longer identify you, for accounting and dispute purposes. We set their retention at seven years from deletion by default; this period is to be confirmed with legal advice.',
        'A minimal deletion log (a one-way hash, timing and counts, with no personal details) is kept for up to 180 days to show the deletion was completed.',
        'Copies in routine backups held by our database provider may persist for a limited time until they expire.',
      ],
    },
    {
      id: 'rights',
      title: 'Export, deletion and your rights',
      body: [
        'In the app, under Profile and then Privacy and data (on the website, Profile, then Preferences), you can download your data as a JSON file (and CSV for workouts, nutrition, measurements and cardio), and delete your account. Deletion is permanent and cannot be undone, so export first if you want a copy.',
        'Depending on where you live, you may have rights such as access, correction, deletion, restriction, objection, portability and withdrawing consent, and the right to complain to your data-protection regulator. Many of these you can do yourself in the app; for anything else, contact us using the details below.',
      ],
    },
    {
      id: 'children',
      title: 'Age',
      body: ['REPWISE is not for children under 13, and we do not knowingly collect their data. If you believe a child has created an account, contact us and we will remove it.'],
    },
    {
      id: 'security',
      title: 'Security',
      body: [
        'Passwords are hashed. Connections use HTTPS in production. Access to your data requires you to be signed in, and each request is limited to your own records. No system is perfectly secure, so use a strong, unique password.',
      ],
    },
    {
      id: 'transfers',
      title: 'Where data is processed',
      body: ['Our providers may process data in countries other than yours. We choose providers that describe safeguards for such transfers, but we cannot promise any specific legal mechanism applies in every case.'],
    },
    {
      id: 'changes',
      title: 'Changes to this policy',
      body: ['We will update this page when our practices change and show the date at the top. For significant changes we will tell you in the app or by email.'],
    },
    {
      id: 'contact',
      title: 'Contact',
      body: ['Questions, requests or complaints about your data can be sent to the contact address shown at the bottom of this page.'],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDocument = {
  slug: 'terms',
  title: 'Terms of Service',
  intro: 'These terms apply when you use REPWISE. By creating an account or using the service you agree to them. If you do not agree, please do not use REPWISE.',
  sections: [
    {
      id: 'eligibility',
      title: 'Who can use REPWISE',
      body: ['You must be at least 13 years old. If you are under the age of majority where you live, use REPWISE with a parent or guardian’s permission. You are responsible for keeping your sign-in details safe and for activity on your account.'],
    },
    {
      id: 'not-medical',
      title: 'Not medical advice',
      body: [
        'REPWISE gives general fitness and nutrition information, including through AI. It is not medical advice, diagnosis or treatment, and does not replace a doctor, physiotherapist or dietitian. Exercise carries risk of injury. Check with a qualified professional before starting or changing a programme, especially if you have a medical condition, injury, are pregnant, or have a history of disordered eating. Stop if you feel pain, dizziness or unwell, and seek help.',
        'Weights, targets and calorie figures shown are estimates from the information you entered. You are responsible for choosing loads and exercises that are safe for you.',
      ],
    },
    {
      id: 'ai',
      title: 'AI features',
      body: ['AI Coach answers are generated automatically and can be incomplete or wrong. Do not rely on them for medical decisions. Calculations such as volume and progression targets come from your records, but you should still use judgement.'],
    },
    {
      id: 'use',
      title: 'Acceptable use',
      bullets: [
        'Do not break the law, attack or overload the service, or try to access other people’s accounts or data.',
        'Do not scrape, resell or reverse engineer the service except where the law allows.',
        'Do not post abusive, hateful or misleading names or content in community features.',
        'Do not share your account or misuse free trials or payments.',
      ],
    },
    {
      id: 'content',
      title: 'Your data',
      body: ['Your workouts, measurements, logs and messages remain yours. You give REPWISE permission to store and process them to provide the service as described in the Privacy Policy. You can export or delete them at any time in the app (Profile, Privacy and data).'],
    },
    {
      id: 'plans',
      title: 'Free and Pro plans',
      body: [
        'REPWISE has a Free plan and a paid Pro plan with extra features. Prices, currencies and the free-trial length are shown in the app before you pay.',
        'Pro is currently bought as a single monthly or yearly period. It does not renew automatically: when the period ends your account returns to Free unless you buy another period, and you keep your data. If this changes, we will tell you before any automatic charge and explain how to cancel.',
        'Payments are processed by Stripe or Paystack. Refund requests are considered case by case; contact us with your payment reference. Nothing in these terms limits rights you have under consumer law.',
      ],
    },
    {
      id: 'community',
      title: 'Community features',
      body: ['Leaderboards, friends and challenges are optional. If you opt in, your chosen display name, handle and progress are visible to other users. You can opt out at any time. We may remove content or accounts that break these terms.'],
    },
    {
      id: 'ip',
      title: 'Our content',
      body: ['REPWISE, its design, exercise library, illustrations and software belong to the operator or its licensors, and are licensed to you for personal use through the service. Some open-source components are credited in the project’s third-party notices.'],
    },
    {
      id: 'availability',
      title: 'Availability and changes',
      body: ['We aim to keep REPWISE running but do not promise it will always be available or error-free. We may change or remove features. Keep your own record of anything you cannot afford to lose; you can export your data in the app (Profile, Privacy and data).'],
    },
    {
      id: 'termination',
      title: 'Ending your account',
      body: ['You can delete your account in the app (Profile, Privacy and data) at any time. We may suspend or end accounts that seriously or repeatedly break these terms. Sections that by nature should continue (such as disclaimers and liability limits) continue after your account ends.'],
    },
    {
      id: 'liability',
      title: 'Disclaimers and liability',
      body: [
        'REPWISE is provided “as is” to the extent the law allows. To the extent the law allows, the operator is not liable for indirect or consequential loss, or for injury or loss resulting from how you use workout or nutrition information. Nothing here excludes liability that cannot be excluded by law.',
      ],
    },
    {
      id: 'law',
      title: 'Governing law',
      body: ['The governing law and the courts that handle disputes will be stated here by the operator before publication.'],
    },
    {
      id: 'changes',
      title: 'Changes to these terms',
      body: ['We may update these terms. The date at the top shows the latest version. If you keep using REPWISE after a change you accept it; for significant changes we will tell you in advance.'],
    },
    {
      id: 'contact',
      title: 'Contact',
      body: ['Questions about these terms can be sent to the contact address shown at the bottom of this page.'],
    },
  ],
};

export const LEGAL_REVIEW_NOTICE =
  'Initial version: this document has not yet been reviewed by a lawyer and should be before the service is publicly launched.';

export const LEGAL_DOCS = { privacy: PRIVACY_POLICY, terms: TERMS_OF_SERVICE } as const;
