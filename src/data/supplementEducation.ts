/**
 * Supplement & performance-drug education content (pure data; shared by web and mobile).
 * Educational information only. It deliberately contains no dosing, cycling, sourcing or
 * "how to use" guidance for anabolic steroids, SARMs or other performance-enhancing drugs.
 */

export type SupplementCategory = 'Evidence-supported' | 'Use with care' | 'Harmful / not recommended';

export type SupplementTopicId =
  | 'creatine'
  | 'mass-gainers'
  | 'protein-supplements'
  | 'anabolic-steroids'
  | 'sarms-and-pheds'
  | 'pre-workout';

export interface SupplementReference {
  title: string;
  source: string;
  year: number;
  url?: string;
}

export interface SupplementMyth {
  myth: string;
  reality: string;
}

export interface SupplementTopic {
  id: SupplementTopicId;
  title: string;
  category: SupplementCategory;
  summary: string;
  whatItIs: string;
  facts: string[];
  myths: SupplementMyth[];
  benefits: string[];
  shortTermRisks: string[];
  longTermRisks: string[];
  safeUse: string[];
  seekMedicalAdvice: string[];
  /** Strong warning; present on steroid / SARM / PED topics. */
  warning?: string;
  references: SupplementReference[];
  lastReviewed: string;
}

export const SUPPLEMENT_CATEGORIES: SupplementCategory[] = [
  'Evidence-supported',
  'Use with care',
  'Harmful / not recommended',
];

export const GENERAL_DISCLAIMER =
  'This is educational information, not medical advice. It does not replace a consultation with a doctor, pharmacist or registered dietitian who knows your health history. Supplement and drug rules, product quality and legal status differ between countries, so check local regulations. If you are unwell or worried about a symptom, speak to a health professional.';

export const HOW_TO_READ: { title: string; intro: string; levels: Array<{ label: string; meaning: string }> } = {
  title: 'How to read this section',
  intro:
    'Each topic separates what is well established from what is popular belief. We lean on position stands from sports-nutrition and medical bodies, systematic reviews and official health-agency guidance, and we say when evidence is limited.',
  levels: [
    { label: 'Facts', meaning: 'Backed by multiple controlled human studies or consensus statements from expert bodies.' },
    { label: 'Myths vs reality', meaning: 'Common claims, with what the research actually shows (including when the evidence is thin or unproven).' },
    { label: 'Evidence-supported', meaning: 'Good human evidence of benefit and a good safety record in healthy adults when used sensibly.' },
    { label: 'Use with care', meaning: 'Some benefit or convenience, but quality, side effects or misuse are real concerns. Food-first is usually better.' },
    { label: 'Harmful / not recommended', meaning: 'Risks clearly outweigh benefits for people training for fitness or looks. Not shortcuts.' },
  ],
};

const REVIEWED = '2026-12';

export const SUPPLEMENT_TOPICS: SupplementTopic[] = [
  {
    id: 'creatine',
    title: 'Creatine',
    category: 'Evidence-supported',
    summary: 'One of the most researched sports supplements. Creatine monohydrate modestly improves strength and lean mass and has a strong safety record in healthy adults.',
    whatItIs:
      'Creatine is a compound your body makes and also gets from meat and fish. About 95% is stored in muscle, where it helps regenerate ATP, the fuel for short, high-intensity efforts like heavy sets and sprints. Supplements raise muscle creatine stores above what a normal diet provides. Creatine monohydrate is the most studied form.',
    facts: [
      'Creatine monohydrate is the most studied and most effective form. No other form has been shown to be better.',
      'Combined with resistance training, it reliably gives small-to-moderate gains in strength, power and lean mass.',
      'A daily intake of about 3–5 g is the evidence-based maintenance range (as in the ISSN position stand). A loading phase is optional; it just fills muscle stores faster, in days rather than weeks.',
      'In healthy people, studies up to several years long have not found kidney or liver damage at recommended intakes.',
      'Creatine can raise blood creatinine slightly. Creatinine is a by-product used in kidney tests, so a test can look worse without real kidney damage. Tell your doctor you take it before any kidney blood test.',
      'Benefits do not depend on timing. Taking it daily, with or without food, with a meal or after training, all work.',
      'It does not need to be cycled on and off. Muscle stores gradually fall back to baseline within weeks of stopping.',
    ],
    myths: [
      { myth: 'Creatine damages your kidneys.', reality: 'Controlled studies in healthy adults at standard intakes show no harm to kidney function. The "scare" comes from higher serum creatinine, which is a lab artefact of taking creatine. People who already have kidney disease should avoid it unless their doctor agrees.' },
      { myth: 'Creatine causes hair loss.', reality: 'This traces back to one small 2009 study in rugby players that found a rise in DHT (a hormone linked to hair loss in genetically prone people). Hair loss itself was not measured and the finding has not been confirmed. It is unproven, not established.' },
      { myth: 'Creatine is a steroid.', reality: 'No. It is a naturally occurring compound found in food and made in your body. It is not a hormone, is not banned in sport and works through energy metabolism, not through androgen receptors.' },
      { myth: 'You must cycle creatine or you will stop making your own.', reality: 'There is no evidence you need to cycle it. Continuous use at 3–5 g/day has been studied without loss of benefit or harm in healthy adults.' },
      { myth: 'Creatine makes you bloated and fat.', reality: 'It draws water into muscle cells, so a small scale-weight rise (about 1–2 kg) in the first weeks is common. That is water inside muscle, not fat, and for most people it is not noticeable bloating.' },
    ],
    benefits: [
      'Small-to-moderate gains in strength and lean mass when combined with resistance training.',
      'More repeated high-intensity efforts, such as extra reps or sprints.',
      'May help older adults retain muscle and strength alongside training.',
      'Vegetarians and vegans, who get little creatine from food, often notice a bigger response.',
      'Cheap compared with most supplements.',
    ],
    shortTermRisks: [
      'Water retention and a 1–2 kg weight rise in the first week or two.',
      'Stomach upset, cramping or diarrhoea, more likely with loading doses or taking a lot at once on an empty stomach.',
      'Some people are non-responders and notice little effect.',
    ],
    longTermRisks: [
      'No clear harm in healthy adults has been shown in studies lasting up to several years at recommended intakes. Very long-term data are more limited.',
      'Effects in people with existing kidney disease, or on kidney-affecting medicines, are not well established, so caution applies.',
    ],
    safeUse: [
      'Choose plain creatine monohydrate. Fancier, pricier forms have no proven advantage.',
      'Use about 3–5 g per day. You can skip loading; just wait 3–4 weeks for stores to fill.',
      'Take it any time of day, with fluid, and keep drinking water normally.',
      'To limit stomach upset, split larger servings across the day or take it with a meal.',
      'Pick products that are independently tested for quality (third-party certification marks such as Informed Sport or NSF Certified for Sport), especially if you compete in tested sport.',
      'Food-first: red meat, fish (herring, salmon) and poultry provide some creatine, but typical diets give far less than supplements do.',
      'Remember that training, enough protein, enough total calories and good sleep drive most of your progress.',
    ],
    seekMedicalAdvice: [
      'You have kidney disease, reduced kidney function, kidney stones or a family history of kidney failure.',
      'You have liver disease.',
      'You take medicines that affect the kidneys (for example NSAID painkillers regularly, some diuretics) or you have diabetes or high blood pressure.',
      'You are pregnant or breastfeeding (not enough safety data).',
      'You are under 18. Use is not recommended without medical guidance.',
      'You develop persistent stomach pain, vomiting, swelling, reduced urine or any unexplained symptom after starting.',
      'You have been told your kidney blood tests are abnormal. Mention creatine so the result is interpreted properly.',
    ],
    references: [
      { title: 'International Society of Sports Nutrition position stand: safety and efficacy of creatine supplementation in exercise, sport, and medicine', source: 'Kreider RB et al., Journal of the International Society of Sports Nutrition 14:18', year: 2017, url: 'https://doi.org/10.1186/s12970-017-0173-z' },
      { title: 'Common questions and misconceptions about creatine supplementation: what does the scientific evidence really show?', source: 'Antonio J et al., Journal of the International Society of Sports Nutrition 18:13', year: 2021, url: 'https://doi.org/10.1186/s12970-021-00412-w' },
      { title: 'Three weeks of creatine monohydrate supplementation affects dihydrotestosterone to testosterone ratio in college-aged rugby players', source: 'van der Merwe J, Brooks NE, Myburgh KH. Clinical Journal of Sport Medicine 19(5):399–404', year: 2009 },
      { title: 'IOC consensus statement: dietary supplements and the high-performance athlete', source: 'Maughan RJ et al., British Journal of Sports Medicine 52:439–455', year: 2018, url: 'https://doi.org/10.1136/bjsports-2018-099027' },
    ],
    lastReviewed: REVIEWED,
  },

  {
    id: 'mass-gainers',
    title: 'Mass gainers',
    category: 'Use with care',
    summary: 'High-calorie powders that are mostly carbohydrate. Convenient for a few people, but usually a pricey, sugary way to eat what real food does better.',
    whatItIs:
      'Mass gainers (weight gainers) are powders designed to add a large number of calories in one drink. A typical serving provides roughly 500–1,250+ kcal, often 50–250 g of carbohydrate and 20–50 g of protein, plus some fat and added vitamins and minerals. The carbohydrate is usually maltodextrin and sugar, which is cheap and mixes well.',
    facts: [
      'Gaining muscle needs a modest calorie surplus, enough protein (about 1.4–2.0 g/kg/day), resistance training and sleep. Calories alone do not build muscle.',
      'A mass gainer is simply a convenient source of calories. It has no special muscle-building property beyond the calories and protein it contains.',
      'Most of the calories come from carbohydrate. Protein content per calorie is often low compared with a standard protein powder.',
      'Many products are high in sugar and maltodextrin, which cause rapid blood sugar rises.',
      'A very large surplus mostly adds body fat. A small to moderate surplus (roughly 250–500 kcal/day above maintenance) gives better lean-gain quality for most people.',
      'Label accuracy and contamination vary between products, as with other supplements.',
    ],
    myths: [
      { myth: 'Mass gainers are needed to build muscle.', reality: 'They are not needed. Any extra calories and protein from food produce the same result. Muscle growth depends on training and a sensible surplus.' },
      { myth: 'More calories means faster muscle gain.', reality: 'Muscle can only be built so fast. Once the surplus is too big, the extra is stored mostly as fat.' },
      { myth: 'A "hardgainer" has a broken metabolism and needs a gainer.', reality: 'Most hard gainers simply under-eat and underestimate how much they need. Tracking intake for a couple of weeks usually shows the gap.' },
      { myth: 'Drinking two or three servings a day is just a "bulk".', reality: 'That can be 2,000–3,000 kcal of mostly sugar. It can upset your gut and displace nutritious food.' },
    ],
    benefits: [
      'Easy calories for people with a small appetite, a very busy schedule or a high energy expenditure.',
      'Quick to prepare and easy to carry.',
      'Helpful as a small add-on for a short period if whole foods are hard to get.',
    ],
    shortTermRisks: [
      'Bloating, gas, stomach upset or diarrhoea, particularly if the product has lactose or a large serving is drunk quickly.',
      'Blood sugar spikes and energy crashes from the sugar load.',
      'Feeling full from a shake and then eating less real food.',
      'Unwanted fat gain if the surplus is too large.',
    ],
    longTermRisks: [
      'Habitual high intake of added sugar is linked to dental cavities, weight gain and worse metabolic health.',
      'People with diabetes or pre-diabetes may find their blood sugar harder to control.',
      'Relying on powders can crowd out the fibre, micronutrients and variety that food provides.',
    ],
    safeUse: [
      'Check the label: calories, sugar and protein per serving. Prefer products with moderate sugar and at least 25–30 g protein per serving.',
      'Start with half a serving to test tolerance. Do not use it to replace meals.',
      'Aim for a modest surplus and track your weight. A gain of around 0.25–0.5 kg per week is plenty for most people.',
      'Food-first calorie boosters: groundnuts and groundnut butter, milk or yoghurt (full cream if you can digest it), oats, rice or yam with a stew, eggs, bananas, avocado, and olive or groundnut oil added to meals.',
      'A homemade shake can beat a commercial gainer: milk, oats, banana, groundnut butter and a spoon of oil, for 600–800 kcal.',
      'Add an extra snack between meals (for example groundnuts and banana, or boiled eggs with bread) rather than adding bulk sugar.',
      'If you want a protein boost, a plain protein powder in a homemade shake is more flexible than a ready-made gainer.',
    ],
    seekMedicalAdvice: [
      'You have diabetes, pre-diabetes or a family history of diabetes.',
      'You have kidney disease, liver disease or digestive conditions such as IBS or coeliac disease.',
      'You are lactose intolerant or have a milk allergy and are unsure the product is safe.',
      'You find it hard to gain weight despite eating well. Unexplained weight loss or low appetite can be a sign of an underlying condition (thyroid, digestive, infection and others).',
      'You have a history of an eating disorder.',
      'You are under 18 and trying to gain weight quickly.',
      'You get persistent diarrhoea, abdominal pain or any allergic reaction.',
    ],
    references: [
      { title: 'International Society of Sports Nutrition position stand: protein and exercise', source: 'Jäger R et al., Journal of the International Society of Sports Nutrition 14:20', year: 2017, url: 'https://doi.org/10.1186/s12970-017-0177-8' },
      { title: 'IOC consensus statement: dietary supplements and the high-performance athlete', source: 'Maughan RJ et al., British Journal of Sports Medicine 52:439–455', year: 2018, url: 'https://doi.org/10.1136/bjsports-2018-099027' },
      { title: 'Dietary Supplements for Exercise and Athletic Performance (fact sheet for health professionals)', source: 'NIH Office of Dietary Supplements', year: 2022, url: 'https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/' },
    ],
    lastReviewed: REVIEWED,
  },

  {
    id: 'protein-supplements',
    title: 'Protein supplements',
    category: 'Evidence-supported',
    summary: 'Whey, casein and plant proteins are a convenient way to reach your protein target. They are food in powder form, not magic, and food protein works just as well.',
    whatItIs:
      'Protein powders are concentrated protein from milk (whey and casein), eggs, or plants (soy, pea, rice and blends). Whey is fast-digesting and rich in leucine. Casein digests slowly. Plant proteins vary in amino-acid profile, and blends such as pea plus rice give a more complete profile.',
    facts: [
      'For people who train with weights, about 1.4–2.0 g of protein per kg of body weight per day is a supported range (ISSN 2017). Many people reach this with food alone.',
      'Spreading protein across 3–5 meals (roughly 0.25–0.4 g/kg per meal) is a reasonable way to support muscle repair.',
      'Powders are not superior to food protein. Their advantage is convenience, cost per gram in some cases, and ease of digestion.',
      'Whey, casein, egg, soy and well-formulated plant blends all support muscle gain when total protein is adequate.',
      'Supplements are not tightly regulated in many countries, and independent testing has found products with inaccurate labels or traces of heavy metals. Quality varies between brands.',
      'In healthy people with normal kidney function, higher-protein diets within these ranges have not been shown to harm the kidneys.',
    ],
    myths: [
      { myth: 'You need a protein shake within 30 minutes of training or you lose gains.', reality: 'The "anabolic window" is much wider than once believed. Total daily protein matters far more than exact timing.' },
      { myth: 'More protein always means more muscle.', reality: 'Benefits level off above roughly 1.6–2.0 g/kg/day for most people. The surplus is just burned or stored as energy.' },
      { myth: 'High protein ruins healthy kidneys.', reality: 'There is no good evidence of harm to healthy kidneys at these intakes. People who already have kidney disease are the exception and need individual advice.' },
      { myth: 'Plant protein cannot build muscle.', reality: 'It can, especially with soy or blends and a slightly higher total intake to offset lower leucine content.' },
      { myth: 'Protein powder is a steroid or "chemical".', reality: 'It is concentrated food protein from milk, eggs or plants.' },
    ],
    benefits: [
      'Helps you reach your daily protein target when appetite, time or budget are limited.',
      'Supports muscle repair and growth when combined with resistance training.',
      'Can help preserve muscle during weight loss and in older adults.',
      'Fast and portable, with few calories compared with some alternatives.',
    ],
    shortTermRisks: [
      'Bloating, gas or diarrhoea, most often from lactose in whey concentrate in people who are lactose intolerant.',
      'Reactions in people with milk, egg or soy allergy.',
      'Products with a lot of added sugar, sweeteners or fillers can upset the stomach.',
      'Contamination or mislabelling in poorly made products.',
    ],
    longTermRisks: [
      'An association between whey protein use and acne has been reported in some studies and case series. It does not affect everyone.',
      'People with existing kidney disease can be harmed by high protein intakes and should only change protein intake with medical supervision.',
      'Repeated exposure to contaminants such as heavy metals in poor-quality products is a concern, though the clinical effect is not well quantified.',
      'Heavy reliance on powder can reduce dietary variety and fibre.',
    ],
    safeUse: [
      'Work out a target first: for example a 70 kg lifter aiming for 1.6 g/kg needs about 112 g per day. Add up what food provides and use powder only to fill the gap.',
      'Food protein sources: eggs, fish, chicken, beef, beans (including moi moi and akara), groundnuts, soy, milk, yoghurt and cheese. Combine plant foods through the day for a fuller amino-acid profile.',
      'If you are lactose intolerant, try whey isolate, a plant protein or lactose-free options.',
      'Choose products with independent third-party testing (for example Informed Sport or NSF Certified for Sport) and a clear label. Be wary of "proprietary blends" and miracle claims.',
      'Keep drinking enough water. Do not exceed your target thinking more is better.',
      'Buy from reputable sellers. Check batch numbers, seals and expiry.',
    ],
    seekMedicalAdvice: [
      'You have kidney disease, kidney stones or reduced kidney function.',
      'You have liver disease or a metabolic condition that affects protein handling.',
      'You have a milk, egg or soy allergy, or severe reactions to a product.',
      'You are pregnant or breastfeeding and thinking of high protein intakes or powders.',
      'You take regular medicines and want to change your diet significantly.',
      'You are under 18 (focus on food first).',
      'You get persistent stomach problems, skin reactions, swelling or breathing difficulty after use.',
    ],
    references: [
      { title: 'International Society of Sports Nutrition position stand: protein and exercise', source: 'Jäger R et al., Journal of the International Society of Sports Nutrition 14:20', year: 2017, url: 'https://doi.org/10.1186/s12970-017-0177-8' },
      { title: 'IOC consensus statement: dietary supplements and the high-performance athlete', source: 'Maughan RJ et al., British Journal of Sports Medicine 52:439–455', year: 2018, url: 'https://doi.org/10.1136/bjsports-2018-099027' },
      { title: 'Dietary Supplements for Exercise and Athletic Performance (fact sheet for health professionals)', source: 'NIH Office of Dietary Supplements', year: 2022, url: 'https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/' },
    ],
    lastReviewed: REVIEWED,
  },

  {
    id: 'anabolic-steroids',
    title: 'Anabolic steroids',
    category: 'Harmful / not recommended',
    summary: 'Synthetic versions of testosterone that carry serious risks to the heart, liver, hormones, fertility and mental health. They are not a safe shortcut.',
    whatItIs:
      'Anabolic-androgenic steroids (AAS) are synthetic drugs related to the male hormone testosterone. They are a different thing from the corticosteroids used for inflammation. In medicine, a small number are prescribed for specific diagnosed conditions. Taking them for muscle or appearance is non-medical use and is associated with a long list of harms.',
    facts: [
      'The body regulates its own testosterone through the brain–pituitary–testes axis (HPG axis). Taking outside testosterone-like drugs switches that system off.',
      'After stopping, natural testosterone can stay low for months or longer, and in some people it does not fully recover. Low mood, low energy, low libido and loss of muscle commonly follow.',
      'In men, use can shrink the testicles, reduce or stop sperm production (infertility), and cause breast tissue growth (gynecomastia).',
      'Cardiovascular harm is well documented: higher blood pressure, unfavourable cholesterol (lower HDL, higher LDL), thickened and weakened heart muscle (cardiomyopathy), blood clots and increased risk of heart attack and stroke.',
      'Oral steroids, especially 17-alpha-alkylated types, are linked to liver injury, including cholestasis, liver tumours and peliosis hepatis (blood-filled cysts).',
      'Psychological effects include irritability, aggression, mood swings, depression and anxiety, and dependence can develop.',
      'In women, effects such as a deeper voice, facial and body hair, clitoral enlargement and menstrual disruption can be permanent (virilization).',
      'In adolescents, steroids can close the growth plates early and permanently reduce adult height, and they interfere with normal puberty.',
      'Anabolic steroids are regulated or controlled in many countries and are illegal to obtain without a prescription in many places. Laws differ, so check your local law. They are banned in tested sport.',
      'Black-market products are often mislabelled, contaminated or counterfeit, and injection carries infection risk.',
    ],
    myths: [
      { myth: '"Everyone at the top uses them, so it\'s the only way."', reality: 'Impressive physiques are built naturally by many people, but it takes years. Social media and selective images exaggerate what is natural and hide the health cost.' },
      { myth: 'Steroids are safe if you are careful.', reality: 'No version of non-medical use is risk-free. Blood tests do not show every harm in time, and some damage (heart, fertility, hormone suppression) can be permanent or only show up years later.' },
      { myth: 'Hormones always bounce back after stopping.', reality: 'Recovery is slow, unpredictable and incomplete in some people. Many end up needing medical treatment for low testosterone.' },
      { myth: 'Muscle gained on steroids is all yours to keep.', reality: 'A large part is typically lost after stopping, and many people regain the results more slowly than they believed.' },
      { myth: 'It is only a problem for professional bodybuilders.', reality: 'Recreational gym-goers are a major group of people harmed, and young users are at special risk.' },
    ],
    benefits: [
      'Legitimate medical benefit exists only under a doctor\'s care for diagnosed conditions (for example certain wasting or hormone-deficiency conditions). That is treatment, not enhancement.',
      'There is no benefit of non-medical use that outweighs the documented health risks.',
    ],
    shortTermRisks: [
      'Acne, oily skin, fluid retention, high blood pressure.',
      'Mood swings, irritability, aggression, insomnia.',
      'Low libido or erectile problems, testicular shrinkage, breast tenderness or growth.',
      'Liver strain or jaundice, especially with oral products.',
      'Injection-site infections or infections from shared equipment.',
      'Counterfeit or contaminated products with unknown contents.',
    ],
    longTermRisks: [
      'Heart disease: cardiomyopathy, heart attack, stroke, blood clots, abnormal cholesterol and arrhythmia.',
      'Persistent low testosterone and need for long-term medical treatment.',
      'Infertility and permanently reduced sperm production.',
      'Liver damage and, rarely, liver tumours.',
      'Depression, anxiety, dependence and withdrawal.',
      'Permanent changes in women (voice, hair, menstruation) and stunted height in adolescents.',
    ],
    safeUse: [
      'There is no "safe" way to use anabolic steroids for muscle building, and this app does not give guidance on using them.',
      'Realistic natural timelines: a beginner who trains well, eats enough protein and calories, and sleeps can expect noticeable change in months and substantial change over 2–5 years. Gains slow down every year, and that is normal.',
      'Focus on the basics that work: progressive overload, 3–5 sessions a week, 1.4–2.0 g/kg protein, a modest calorie surplus, 7–9 hours of sleep.',
      'Evidence-supported aids: creatine monohydrate and, if needed, protein powder to fill gaps.',
      'If you feel pressure to look a certain way, or feel dissatisfied with your body, speaking to a counsellor or a doctor can help. Muscle dysmorphia is real and treatable.',
      'Being under pressure from friends or a gym? You are allowed to say no. Peers who are natural exist in every gym.',
      'If you are already using steroids, or have used them, do not stop suddenly on your own. Speak to a doctor, who can check your health, assess your hormones and support you confidentially.',
    ],
    seekMedicalAdvice: [
      'You are using, have used, or are thinking about using anabolic steroids. A doctor can check your health and talk to you in confidence.',
      'Chest pain, shortness of breath, palpitations, fainting, severe headache or swollen legs. Get urgent care.',
      'Yellow skin or eyes (jaundice), dark urine, severe tiredness, itching or abdominal pain.',
      'Low mood, depression, thoughts of self-harm, extreme aggression, anxiety, or trouble stopping. Seek help urgently.',
      'Low libido, erectile problems, testicular shrinkage, breast lumps or fertility problems.',
      'You are a woman with voice deepening, new facial hair or menstrual changes.',
      'You are under 18 or a parent concerned about a teenager. Growth and development can be permanently affected.',
      'You have heart, liver, kidney or mental-health conditions, or take regular medicines.',
      'Legitimate testosterone replacement therapy (TRT) is a medical treatment for diagnosed deficiency and needs a doctor\'s assessment and monitoring. It is not the same thing as buying steroids for performance.',
    ],
    warning:
      'Anabolic steroids can cause serious, sometimes permanent damage to your heart, liver, hormones, fertility and mental health. They are not a shortcut and not safe for building muscle or improving your look. This app does not offer, and will not give, advice on how to use them. Legal status differs by country, and in many places obtaining them without a prescription is illegal. If you are using or struggling, talk to a doctor. It can be confidential.',
    references: [
      { title: 'Adverse health consequences of performance-enhancing drugs: an Endocrine Society scientific statement', source: 'Pope HG Jr et al., Endocrine Reviews 35(3):341–375', year: 2014, url: 'https://doi.org/10.1210/er.2013-1058' },
      { title: 'Anabolic steroids (DrugFacts)', source: 'National Institute on Drug Abuse (NIDA), US National Institutes of Health', year: 2018 },
      { title: 'The World Anti-Doping Agency Prohibited List', source: 'World Anti-Doping Agency (WADA)', year: 2026, url: 'https://www.wada-ama.org/en/prohibited-list' },
    ],
    lastReviewed: REVIEWED,
  },

  {
    id: 'sarms-and-pheds',
    title: 'SARMs & other performance drugs',
    category: 'Harmful / not recommended',
    summary: 'SARMs, clenbuterol, growth hormone products, prohormones, diuretics and DNP are unapproved or dangerous for fitness use. Many products are mislabelled, and long-term safety is unknown.',
    whatItIs:
      'Selective androgen receptor modulators (SARMs) are experimental compounds designed to act on androgen receptors. None is approved for any use by regulators such as the US FDA. They are sold online as "research chemicals" or supplements. This page also covers other drugs used for image or performance: clenbuterol, growth hormone and IGF-1 products, prohormones, diuretics and DNP.',
    facts: [
      'SARMs are investigational. No SARM has been approved anywhere for treating a condition or for enhancing performance, and there are no reliable long-term human safety data.',
      'A 2017 study in JAMA analysed products sold online as SARMs: many did not contain what the label claimed, some contained none of the stated compound, and some contained unapproved substances or different doses.',
      'Reports link SARMs to liver injury, suppression of natural testosterone and cardiovascular concerns. The US FDA has issued warnings about SARM-containing products marketed for bodybuilding.',
      'Clenbuterol is a bronchodilator approved in some countries for animals and, in a few, for asthma. Misuse can cause fast heart rate, tremor, palpitations, electrolyte problems and cardiac events. It is banned in sport.',
      'Growth hormone (GH) and IGF-1 products are prescription medicines for specific deficiencies. Misuse is associated with fluid retention, joint pain, carpal tunnel syndrome, impaired glucose tolerance and diabetes risk. Illegal products may be fake or unsafe.',
      'Prohormones are precursors that the body converts into active hormones. They carry steroid-like risks (hormone suppression, liver and cardiovascular harm) and are controlled or banned in many places.',
      'Diuretics are used to drop water weight quickly. Misuse can cause dehydration, dangerous electrolyte imbalance, cramps, fainting and kidney injury. They are banned in sport because they mask other drugs.',
      'DNP (2,4-dinitrophenol) is an industrial chemical that has caused many deaths. It dangerously overheats the body and there is no safe dose. It is not a weight-loss aid.',
      'All of these classes are prohibited in tested sport, and many are illegal to sell or possess without authorisation in various countries. Check local law.',
    ],
    myths: [
      { myth: 'SARMs are "steroids without the side effects".', reality: 'That claim is not supported. Users report hormone suppression and liver injury, and no one knows the long-term effects because the research was never completed.' },
      { myth: 'If it is sold as a supplement, it must be tested and safe.', reality: 'Products sold as SARMs are not approved and are often mislabelled or contaminated. The seller\'s label cannot be trusted.' },
      { myth: 'Fat burners like clenbuterol or DNP are a fast, acceptable way to get lean.', reality: 'They can stress the heart or overheat the body. DNP has caused deaths. Sustainable fat loss from a calorie deficit, protein and training is safer and lasts.' },
      { myth: 'Growth hormone makes you bigger and younger.', reality: 'In healthy adults it has limited proof of improving strength or performance and has many side effects.' },
      { myth: 'Diuretics help you "cut" fat.', reality: 'They only remove water, not fat, and can cause serious fluid and electrolyte problems.' },
    ],
    benefits: [
      'No proven benefit for healthy people training for fitness or looks that outweighs the risks.',
      'Some of these substances (for example growth hormone, diuretics) are legitimate prescription medicines for diagnosed conditions under medical supervision. That is different from enhancement use.',
    ],
    shortTermRisks: [
      'Palpitations, tremor, anxiety, insomnia and high heart rate (stimulant-type drugs like clenbuterol).',
      'Cramps, dizziness, fainting and dehydration (diuretics).',
      'Fever, sweating, rapid breathing and collapse (DNP). A medical emergency.',
      'Suppressed natural testosterone, low mood and low libido (SARMs, prohormones).',
      'Unknown contents: contamination, wrong substance or wrong strength.',
    ],
    longTermRisks: [
      'Liver injury and cholestasis.',
      'Cardiovascular damage and abnormal cholesterol.',
      'Long-lasting hormone suppression and fertility problems.',
      'Diabetes risk and joint or tissue overgrowth with misuse of growth hormone.',
      'Unknown risks, because long-term human studies do not exist for SARMs.',
      'Disciplinary bans and legal trouble in sport and in some countries.',
    ],
    safeUse: [
      'There is no safe, recommended way to use these substances for performance or appearance, and this app does not provide any guidance on doing so.',
      'Get lean safely with a moderate calorie deficit (roughly 300–500 kcal/day), 1.6–2.2 g/kg protein, resistance training, daily steps and 7–9 hours of sleep.',
      'Build muscle with progressive overload, enough food and patience. Expect steady, not dramatic, progress.',
      'Evidence-supported supplements, if you want any: creatine monohydrate, protein powder to fill gaps, and caffeine in moderation.',
      'If you are a competitive athlete, check the WADA Prohibited List and use third-party tested supplements, because supplements can be contaminated with banned substances.',
      'If you are already using any of these, speak to a doctor or pharmacist for a health check. Do not make changes on your own.',
    ],
    seekMedicalAdvice: [
      'You are using, have used, or are tempted by SARMs, clenbuterol, growth hormone, prohormones, diuretics, DNP or similar.',
      'Chest pain, palpitations, a racing or irregular heartbeat, fainting, or shortness of breath. Seek emergency care.',
      'High body temperature, heavy sweating or confusion after any "fat-burner" or DNP. This is an emergency.',
      'Yellow eyes or skin, dark urine, pale stools, itching or upper-right abdominal pain.',
      'Severe muscle cramps, weakness, or very little urine.',
      'Mood changes, anxiety, depression, or trouble sleeping after starting any of these.',
      'You are under 18, pregnant or breastfeeding, or have heart, liver, kidney, thyroid or mental-health conditions.',
      'You take medications and are unsure how they would interact.',
    ],
    warning:
      'SARMs, clenbuterol, growth hormone and IGF-1 products, prohormones, diuretics and DNP are not safe shortcuts. SARMs are unapproved experimental drugs sold with unreliable labels, and DNP has caused deaths. This app gives no guidance on using any of them. If you have taken one and feel unwell, get medical help promptly. Doctors can help without judgement.',
    references: [
      { title: 'Chemical composition and labeling of substances marketed as selective androgen receptor modulators and sold via the Internet', source: 'Van Wagoner RM et al., JAMA 318(20):2004–2010', year: 2017, url: 'https://doi.org/10.1001/jama.2017.17069' },
      { title: 'FDA warns against using SARMs in products marketed for performance enhancement and bodybuilding', source: 'US Food and Drug Administration (consumer update and warning letters)', year: 2019 },
      { title: 'Adverse health consequences of performance-enhancing drugs: an Endocrine Society scientific statement', source: 'Pope HG Jr et al., Endocrine Reviews 35(3):341–375', year: 2014, url: 'https://doi.org/10.1210/er.2013-1058' },
      { title: 'The World Anti-Doping Agency Prohibited List', source: 'World Anti-Doping Agency (WADA)', year: 2026, url: 'https://www.wada-ama.org/en/prohibited-list' },
    ],
    lastReviewed: REVIEWED,
  },

  {
    id: 'pre-workout',
    title: 'Pre-workout supplements',
    category: 'Use with care',
    summary: 'Mostly caffeine plus a few extras. Caffeine does help performance, but many products are overdosed, mixed with questionable stimulants, and wreck sleep.',
    whatItIs:
      'Pre-workout powders and drinks blend ingredients meant to boost energy and focus. Typical ingredients are caffeine (about 150–400 mg per serving), beta-alanine (causes harmless tingling), citrulline, creatine, taurine and niacin (can cause a flushing sensation). Some products also contain stimulants such as yohimbine, or DMAA-type compounds, which are best avoided.',
    facts: [
      'Caffeine is the best-supported performance ingredient. Doses of about 3–6 mg/kg body weight taken roughly 60 minutes before exercise improve endurance, strength and power in many people (ISSN 2021). Lower doses often work.',
      'For healthy adults, intakes up to about 400 mg of caffeine per day are generally considered not to raise safety concerns (EFSA, FDA). Single doses up to about 200 mg are considered safe too.',
      'In pregnancy, the common guidance is to limit caffeine to 200 mg per day or less.',
      'Caffeine tolerance builds, so the same dose has less effect over time, and withdrawal causes headache and fatigue.',
      'Late-day caffeine can disrupt sleep, which hurts recovery and muscle gain. Its effects can last 6+ hours.',
      'Beta-alanine causes tingling (paraesthesia) that is harmless. Citrulline and creatine have some evidence of benefit; the effect of many other ingredients is small or unproven.',
      'Some products list a "proprietary blend" without amounts, so you cannot know your caffeine dose. Products can contain more than the label says.',
      'Stimulants like DMAA, and strong stimulant mixes, have been linked to dangerous blood pressure and heart problems, and some are banned or restricted in sport and in many countries.',
    ],
    myths: [
      { myth: 'A bigger scoop means a better workout.', reality: 'Past a moderate caffeine dose, benefits level off and side effects rise.' },
      { myth: 'You need a pre-workout to train hard.', reality: 'Sleep, food and a coffee or tea can do the same. Many strong lifters use none.' },
      { myth: 'Tingling or a flush means it is working.', reality: 'Tingling from beta-alanine and a flush from niacin are just side effects of those ingredients, not signs of effectiveness.' },
      { myth: '"Natural" or "herbal" stimulants are safer.', reality: 'Stimulant potency does not depend on source. Some herbal stimulants (yohimbine, synephrine, DMAA) can be hazardous.' },
      { myth: 'Caffeine dehydrates you in a serious way.', reality: 'Habitual moderate caffeine intakes do not cause meaningful dehydration, but very high doses may cause problems for other reasons.' },
    ],
    benefits: [
      'Improved alertness and perceived effort, and in many people better strength, power and endurance (from caffeine).',
      'May improve training quality when you are tired or train early in the morning.',
      'Citrulline and creatine inclusions may give small additional benefits.',
    ],
    shortTermRisks: [
      'Jitters, restlessness, anxiety, nausea and stomach upset.',
      'Fast or irregular heartbeat and palpitations.',
      'Raised blood pressure.',
      'Insomnia and poor sleep quality if taken late.',
      'Headache, and the post-workout crash.',
      'Tingling or itchy flushing from beta-alanine or niacin.',
      'Interactions with stimulant medicines.',
    ],
    longTermRisks: [
      'Habitual use can mean dependency, tolerance and withdrawal symptoms (headaches, irritability) when you stop.',
      'Chronic sleep loss from late-day dosing can undercut recovery, mood and body composition.',
      'Regularly exceeding about 400 mg per day (counting coffee, tea, energy drinks) increases the chance of heart-rhythm problems, anxiety and sleep issues in sensitive people.',
      'Long-term safety of lesser-known ingredients and proprietary blends is not well studied.',
    ],
    safeUse: [
      'Work out your total caffeine: pre-workout + coffee + tea + cola + energy drinks. Keep it at or below about 400 mg/day, and well below that if you are sensitive.',
      'Start with half a serving. A dose of about 3 mg/kg (around 200 mg for a 70 kg person) is often enough.',
      'Avoid products with DMAA-type compounds, yohimbine, synephrine or "proprietary blends" that hide doses.',
      'Do not take it within 6–8 hours of bedtime. Train in the evening? Pick a caffeine-free option.',
      'Take days off to keep tolerance down.',
      'Cheap and simple alternatives: a cup of coffee or strong tea 45–60 minutes before training, a banana or other carbohydrate snack, enough water and a good night\'s sleep.',
      'Don\'t combine with other stimulants, alcohol or energy drinks.',
      'Look for third-party tested products.',
    ],
    seekMedicalAdvice: [
      'You have a heart condition, arrhythmia, high blood pressure or a family history of sudden cardiac death.',
      'You take stimulant or ADHD medicines, antidepressants (especially MAO inhibitors), blood-pressure medicines, thyroid medication or other prescription drugs.',
      'You are pregnant, trying to conceive or breastfeeding (limit caffeine to about 200 mg/day or less).',
      'You have anxiety, panic attacks, insomnia, migraines, reflux or an eating disorder.',
      'You experience chest pain, palpitations, fainting, severe headache or shortness of breath. Stop and get urgent help.',
      'You are under 18. Pre-workout and high caffeine intakes are not recommended for teenagers.',
      'You have liver or kidney disease, or diabetes.',
    ],
    references: [
      { title: 'International Society of Sports Nutrition position stand: caffeine and exercise performance', source: 'Guest NS et al., Journal of the International Society of Sports Nutrition 18:1', year: 2021, url: 'https://doi.org/10.1186/s12970-020-00383-4' },
      { title: 'Scientific opinion on the safety of caffeine', source: 'EFSA Panel on Dietetic Products, Nutrition and Allergies, EFSA Journal 13(5):4102', year: 2015, url: 'https://doi.org/10.2903/j.efsa.2015.4102' },
      { title: 'Moderate caffeine consumption during pregnancy (Committee Opinion No. 462)', source: 'American College of Obstetricians and Gynecologists, Obstetrics & Gynecology 116:467–468', year: 2010 },
      { title: 'IOC consensus statement: dietary supplements and the high-performance athlete', source: 'Maughan RJ et al., British Journal of Sports Medicine 52:439–455', year: 2018, url: 'https://doi.org/10.1136/bjsports-2018-099027' },
    ],
    lastReviewed: REVIEWED,
  },
];

export function getTopic(id: string | undefined | null): SupplementTopic | undefined {
  if (!id) return undefined;
  return SUPPLEMENT_TOPICS.find((t) => t.id === id);
}

export const SUPPLEMENT_TOPICS_BY_CATEGORY = (): Array<{ category: SupplementCategory; topics: SupplementTopic[] }> =>
  SUPPLEMENT_CATEGORIES.map((category) => ({ category, topics: SUPPLEMENT_TOPICS.filter((t) => t.category === category) })).filter(
    (g) => g.topics.length > 0,
  );
