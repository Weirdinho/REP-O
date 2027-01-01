import { DEFAULT_PLAN_LIMITS } from '../../data/planFeatures.ts';

/**
 * FAQ copy. The same questions/answers are mirrored as FAQPage JSON-LD in index.html —
 * keep both in sync when editing.
 */
/** The number of saved plans on Free; the server enforces the same constant. `planFeatures.test.ts` checks that index.html says it too. */
const PLANS = DEFAULT_PLAN_LIMITS.savedPlans;

export const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: 'Is REPWISE really free to start?',
    a: `Yes. The free plan includes unlimited workout logging with a rest timer, personal-record detection and history, the workout generator, animated exercise demos, next-session targets, up to ${PLANS} saved workout plans, the AI coach, food, calorie, macro and water tracking, and basic analytics (weekly and monthly summaries, consistency, body-weight and goal tracking, measurements and a calendar). No card is needed to sign up.`,
  },
  {
    q: 'What do I get with Pro?',
    a: `Pro removes the ${PLANS}-plan limit, shows stalled lifts and what to change, and adds multi-week programmes, full strength history, muscle detail and recovery, cardio analytics and a monthly report. For food it adds saved meals, copying a day, pantry matching, a two-week meal plan with a shopping list and more meal and label photos a day. The AI coach can also read your own food log. The pricing table lists every difference.`,
  },
  {
    q: 'Is there a free trial, and how do I cancel?',
    a: 'When a trial is available you will see it on the Pro plan, and it is offered once per account. You can cancel from your profile settings at any time. If you have paid for a period, you keep Pro until that period ends; a trial ends immediately when cancelled.',
  },
  {
    q: 'How does the AI coach work, and can I trust it?',
    a: 'The coach is an AI assistant that sees your profile and training history and answers in plain language. It gives general fitness guidance, not medical advice, and it can be wrong, so see a healthcare professional for pain or injury. On the free plan it never receives your nutrition logs; on Pro it can use them.',
  },
  {
    q: 'Which currencies and payment methods are supported?',
    a: 'Pro is priced in US dollars and Nigerian naira. Card payments in USD go through Stripe and NGN payments go through Paystack. Prices on this page are loaded live from the app, so what you see is what you pay.',
  },
  {
    q: 'Where does REPWISE work?',
    a: 'REPWISE runs in your browser on phone, tablet or desktop and can be installed to your home screen as a web app. Native mobile apps are in development and are not released yet.',
  },
  {
    q: 'What happens to my data?',
    a: 'Your workouts, measurements and food logs are saved to your account so you can see your history and analytics on any device. You can download your data or permanently delete your account in your Profile (Preferences tab). See the Privacy Policy and Terms of Service linked in the footer for details.',
  },
];
