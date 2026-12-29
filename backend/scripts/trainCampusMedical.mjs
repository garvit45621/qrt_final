import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const URGENCY_MAP = {
  unconscious_cpr: 'CRITICAL — Call Campus Ambulance / 108 immediately',
  bleeding_trauma: 'HIGH — Control bleeding & evacuate to Medical Center',
  breathing_chest: 'CRITICAL / HIGH — Check airway & escalate if persistent',
  fracture_injury: 'HIGH — Immobilize & avoid moving head/neck/spine',
  burn_heat_poison: 'HIGH — Cool/flush area & contact Medical Center',
  fever_infection_pain: 'MODERATE — Monitor vitals & escort to Campus Clinic',
};

const CAMPUS_LOCATIONS = [
  'in the hostel',
  'in the classroom',
  'at the sports ground',
  'near the canteen',
  'in the chemistry lab',
  'in the library',
  'on the stairs',
  'during exam',
  'at the main gate',
  'in the workshop',
];

const ONSET_PREFIXES = [
  'Student has',
  'Sudden',
  'Emergency:',
  'Person complaining of',
  'Case of',
  'Acute',
  'Reporting',
  'Help needed for',
];

const CONDITIONS = [
  // 1. unconscious_cpr (10 conditions)
  {
    disease: 'Vasovagal Syncope (Fainting)',
    cat: 'unconscious_cpr',
    phrases: [
      'fainted and collapsed', 'unconscious after standing long', 'vasovagal syncope fainting',
      'student passed out suddenly', 'lightheaded then fainted', 'fainting spell in assembly',
    ],
    steps: [
      'Lay the student flat on their back and elevate both legs 30 cm if no injury is suspected.',
      'Loosen tight collars, ties, or belts and ensure fresh airflow around them.',
      'Check breathing and pulse; if unresponsive >1 minute or not breathing normally, call 108.',
      'Once awake, keep them lying down for 10 minutes before offering small sips of water.',
    ],
  },
  {
    disease: 'Sudden Cardiac Arrest / Unresponsive',
    cat: 'unconscious_cpr',
    phrases: [
      'unresponsive not breathing', 'no pulse cardiac arrest', 'collapsed and not breathing',
      'needs cpr immediately', 'unconscious no normal breathing', 'sudden collapse no response',
    ],
    steps: [
      'Check scene safety, tap shoulders firmly, and shout to confirm unresponsiveness.',
      'Call Campus Ambulance / 108 immediately and send someone for the nearest AED.',
      'Start chest compressions immediately: 100–120/min, 5 cm deep in center of chest.',
      'Continue CPR without interruption until AED pads are applied or paramedics take over.',
    ],
  },
  {
    disease: 'Seizure / Epilepsy Episode',
    cat: 'unconscious_cpr',
    phrases: [
      'having a seizure convulsions', 'epilepsy fit shaking', 'jerking movements unconscious',
      'student having fits', 'seizure episode foaming mouth', 'tonic clonic seizure',
    ],
    steps: [
      'Clear hard or sharp objects away from the student and cushion their head with a jacket/bag.',
      'Do NOT restrain movements or put anything (water, spoon, fingers) into their mouth.',
      'Time the seizure; if it lasts >5 minutes or repeats, call 108 immediately.',
      'After shaking stops, roll them into the recovery position and stay until fully alert.',
    ],
  },
  {
    disease: 'Hypoglycemia (Low Blood Sugar Collapse)',
    cat: 'unconscious_cpr',
    phrases: [
      'low blood sugar fainting', 'hypoglycemia diabetic collapse', 'shaky sweaty confused skipped meals',
      'diabetic student dizzy weak', 'blood sugar drop unconscious', 'hypoglycemic shock',
    ],
    steps: [
      'Check if the student is awake enough to swallow safely; NEVER give liquids if unconscious.',
      'If alert, give fast sugar: 15 g glucose tablets, fruit juice, or 3 teaspoons sugar in water.',
      'If unconscious or unable to swallow, place in recovery position and call Campus Medical / 108.',
      'Recheck alertness after 10–15 minutes and escort to Campus Health Center.',
    ],
  },
  {
    disease: 'Anaphylaxis (Severe Allergic Reaction)',
    cat: 'unconscious_cpr',
    phrases: [
      'severe allergic reaction swelling', 'anaphylaxis throat swelling', 'hives and trouble breathing',
      'allergic shock after eating peanuts', 'face lips swollen allergic', 'anaphylactic reaction',
    ],
    steps: [
      'Call Campus Ambulance / 108 immediately—anaphylaxis is life-threatening.',
      'Check if the student carries an epinephrine auto-injector (EpiPen) and help administer to outer thigh.',
      'Keep them lying flat with legs raised (or upright if breathing is difficult).',
      'Monitor airway and breathing continuously; prepare for CPR if unresponsive.',
    ],
  },
  {
    disease: 'Choking / Airway Obstruction',
    cat: 'unconscious_cpr',
    phrases: [
      'choking on food cannot breathe', 'airway blocked clutching throat', 'unable to cough or speak choking',
      'food stuck in throat', 'choking in mess canteen', 'severe airway obstruction',
    ],
    steps: [
      'Ask "Are you choking?" If they cannot cough or speak, act immediately.',
      'Give 5 firm back blows between shoulder blades with heel of hand.',
      'If still blocked, perform 5 abdominal thrusts (Heimlich maneuver) inward and upward.',
      'Alternate 5 back blows and 5 abdominal thrusts; if unconscious, call 108 and start CPR.',
    ],
  },
  {
    disease: 'Alcohol / Substance Intoxication Collapse',
    cat: 'unconscious_cpr',
    phrases: [
      'unresponsive overdose intoxication', 'passed out substance poisoning', 'slow breathing unresponsive',
      'alcohol poisoning unconscious', 'drug overdose drowsy', 'intoxicated student collapsed',
    ],
    steps: [
      'Check responsiveness and breathing; call Campus Medical / 108 immediately if breathing is slow (<8/min).',
      'Place the student in the recovery position on their side so vomit cannot block the airway.',
      'Do NOT leave them alone to "sleep it off" and do NOT force coffee or cold showers.',
      'Keep any packaging/substance details for medical responders.',
    ],
  },
  {
    disease: 'Orthostatic Hypotension',
    cat: 'unconscious_cpr',
    phrases: [
      'blacked out standing up fast', 'orthostatic hypotension dizzy', 'vision went dark standing',
      'faint feeling after getting up', 'blood pressure drop standing', 'near fainting episode',
    ],
    steps: [
      'Help the student sit or lie down immediately to prevent a fall injury.',
      'Elevate legs slightly and loosen tight clothing around neck and waist.',
      'Provide water/ORS once fully alert and advise slow standing.',
      'Escort to Campus Clinic if episodes repeat or chest pain occurs.',
    ],
  },
  {
    disease: 'Drowning / Near-Drowning (Pool)',
    cat: 'unconscious_cpr',
    phrases: [
      'pulled from swimming pool unconscious', 'near drowning water inhalation', 'not breathing after pool rescue',
      'coughing water near drowning', 'submersion injury pool', 'drowning emergency',
    ],
    steps: [
      'Ensure rescuer safety and remove the person from water onto a flat firm surface.',
      'Check breathing; if not breathing, call 108 and begin CPR (including rescue breaths if trained).',
      'Do NOT attempt to press water out of the stomach—focus on airway and compressions.',
      'Keep warm with dry blankets and transport to hospital even if they recover (risk of secondary drowning).',
    ],
  },
  {
    disease: 'Transient Loss of Consciousness (Post-Exercise)',
    cat: 'unconscious_cpr',
    phrases: [
      'collapsed after running track', 'fainted during sports practice', 'post exercise collapse',
      'blacked out after sprint', 'exhaustion collapse on field', 'athlete fainted',
    ],
    steps: [
      'Move to shade, lay flat with legs elevated, and check airway/breathing.',
      'Cool skin with wet cloths on neck, forehead, and armpits.',
      'If unresponsive >60 seconds or chest pain preceded collapse, call 108 immediately.',
      'Offer small sips of ORS/water only when fully conscious and alert.',
    ],
  },

  // 2. bleeding_trauma (10 conditions)
  {
    disease: 'Heavy Bleeding / Deep Laceration',
    cat: 'bleeding_trauma',
    phrases: [
      'heavy bleeding deep cut', 'profuse blood loss wound', 'severe laceration bleeding',
      'deep glass cut bleeding', 'arterial bleeding emergency', 'wound won’t stop bleeding',
    ],
    steps: [
      'Put on disposable gloves and apply firm, direct pressure using sterile gauze or clean cloth.',
      'Elevate the injured limb above heart level if no fracture is suspected.',
      'Do NOT remove blood-soaked gauze; layer fresh gauze on top and maintain firm pressure.',
      'Watch for shock (pale clammy skin, rapid pulse) and transport urgently to Medical Center.',
    ],
  },
  {
    disease: 'Nosebleed (Epistaxis)',
    cat: 'bleeding_trauma',
    phrases: [
      'nosebleed bleeding from nose', 'epistaxis nose bleeding', 'blood dripping from nostril',
      'nose started bleeding in heat', 'nosebleed after hit', 'continuous nose bleed',
    ],
    steps: [
      'Have the student sit upright and lean SLIGHTLY FORWARD (do NOT tilt head back).',
      'Pinch the soft part of the nose just below the bony bridge firmly for 10–15 minutes.',
      'Breathe through the mouth and spit out any blood rather than swallowing it.',
      'Apply a cold compress on the nose bridge; seek medical care if bleeding lasts >20 minutes.',
    ],
  },
  {
    disease: 'Minor Cut / Abrasion / Road Rash',
    cat: 'bleeding_trauma',
    phrases: [
      'minor cut bleeding', 'scraped knee abrasion', 'road rash from bike fall',
      'superficial wound skin scrape', 'small cut on hand', 'bruised and scraped',
    ],
    steps: [
      'Wash hands / wear gloves, then rinse the wound gently with clean running water.',
      'Apply gentle pressure with sterile gauze until oozing stops.',
      'Apply antiseptic solution/ointment and cover with a clean sterile bandage.',
      'Check tetanus vaccination status at Campus Clinic for dirty/outdoor scrapes.',
    ],
  },
  {
    disease: 'Puncture Wound / Embedded Object',
    cat: 'bleeding_trauma',
    phrases: [
      'puncture wound nail glass', 'object stuck in foot hand', 'impaled splinter metal piece',
      'deep puncture injury', 'stepped on sharp nail', 'glass shard embedded in skin',
    ],
    steps: [
      'Do NOT pull out a large or deeply embedded object (it may be plugging bleeding).',
      'Apply gentle pressure around the object with bulky gauze to control bleeding.',
      'Stabilize the object with padded dressings so it does not shift during transport.',
      'Escort to Medical Center for sterile removal and tetanus prophylaxis.',
    ],
  },
  {
    disease: 'Scalp Laceration / Head Cut',
    cat: 'bleeding_trauma',
    phrases: [
      'head cut bleeding scalp', 'scalp laceration blood', 'hit head bleeding heavily',
      'cut on forehead bleeding', 'head wound after fall', 'bleeding from scalp',
    ],
    steps: [
      'Apply gentle, direct pressure with sterile gauze—avoid pressing hard if skull fracture is possible.',
      'Keep the student seated or lying still with head slightly raised.',
      'Check for concussion signs: confusion, vomiting, drowsiness, or unequal pupils.',
      'Escort to Medical Center; call 108 if any neurological signs appear.',
    ],
  },
  {
    disease: 'Crush / Pinch Finger or Limb Injury',
    cat: 'bleeding_trauma',
    phrases: [
      'finger crushed in door', 'hand pinched heavy gym weight', 'crush injury swelling',
      'nail bed bleeding crushed', 'limb trapped heavy object', 'crushed toe injury',
    ],
    steps: [
      'Remove the crushing object carefully if safe, and check circulation/sensation.',
      'Control any bleeding with sterile gauze and apply a wrapped cold pack to reduce swelling.',
      'Remove rings or watches immediately before swelling progresses.',
      'Refer to Medical Center for X-ray if pain is severe or deformity is visible.',
    ],
  },
  {
    disease: 'Mouth / Lip / Gum Bleeding',
    cat: 'bleeding_trauma',
    phrases: [
      'bleeding lip cut mouth', 'gum bleeding after hit', 'bitten tongue bleeding',
      'mouth injury blood', 'split lip sports', 'oral bleeding trauma',
    ],
    steps: [
      'Have the student sit leaning forward and rinse gently with cool clean water.',
      'Press sterile gauze directly against the bleeding lip, tongue, or gum for 10 minutes.',
      'Apply a cold pack externally to reduce swelling.',
      'Seek dental/medical care if the cut is deep or a tooth is loose/knocked out.',
    ],
  },
  {
    disease: 'Knocked-Out Tooth (Dental Avulsion)',
    cat: 'bleeding_trauma',
    phrases: [
      'tooth knocked out bleeding', 'broken tooth sports injury', 'dental avulsion',
      'front tooth fell out hit', 'chipped tooth bleeding', 'tooth trauma',
    ],
    steps: [
      'Pick up the tooth ONLY by the crown (white top), never touch the root.',
      'If dirty, rinse briefly with milk or saline (do not scrub); store in cold milk or saliva.',
      'Have the student bite gently on sterile gauze to stop socket bleeding.',
      'Get to a dentist/hospital within 30–60 minutes for best chance of reimplantation.',
    ],
  },
  {
    disease: 'Blister / Friction Wound',
    cat: 'bleeding_trauma',
    phrases: [
      'painful foot blister burst', 'friction blister bleeding', 'shoe bite wound',
      'torn blister skin', 'blister on heel', 'raw friction sore',
    ],
    steps: [
      'Do NOT pop an intact blister; if already torn, wash gently with clean water.',
      'Leave the overlying skin flap in place as a natural protective barrier.',
      'Apply antiseptic ointment and cover with a cushioned sterile dressing.',
      'Monitor for redness, pus, or warmth indicating infection.',
    ],
  },
  {
    disease: 'Lab Glassware Cut (Non-Chemical)',
    cat: 'bleeding_trauma',
    phrases: [
      'cut by broken beaker', 'test tube broke cut hand', 'lab glass laceration',
      'sharp glass wound finger', 'glass cut in lab', 'broken flask injury',
    ],
    steps: [
      'Rinse briefly under clean water to flush tiny glass fragments if no chemical was inside.',
      'Apply firm direct pressure with sterile gauze to stop bleeding.',
      'Do NOT dig into the wound with tweezers if glass is deep.',
      'Transport to Campus Clinic for inspection, closure, and tetanus check.',
    ],
  },

  // 3. breathing_chest (10 conditions)
  {
    disease: 'Acute Asthma Attack',
    cat: 'breathing_chest',
    phrases: [
      'asthma attack wheezing', 'shortness of breath inhaler', 'tight chest wheezing asthma',
      'difficulty breathing dust trigger', 'asthmatic student gasping', 'severe wheeze',
    ],
    steps: [
      'Help the student sit upright (leaning slightly forward—never lay them flat).',
      'Assist them with their prescribed reliever inhaler (e.g., salbutamol: 2–4 puffs via spacer if available).',
      'Keep them calm and guide slow, steady breaths away from dust/smoke triggers.',
      'If breathing does not improve within 5–10 minutes or lips turn bluish, call 108 immediately.',
    ],
  },
  {
    disease: 'Panic Attack / Hyperventilation',
    cat: 'breathing_chest',
    phrases: [
      'panic attack hyperventilating', 'breathing too fast anxious', 'chest tight trembling panic',
      'exam stress panic attack', 'tingling fingers fast breathing', 'acute anxiety attack',
    ],
    steps: [
      'Move the student to a quiet, well-ventilated room away from crowds.',
      'Speak calmly and guide paced breathing: 4-sec inhale, 4-sec hold, 6-sec slow exhale.',
      'Do NOT use a paper bag; reassure them that panic symptoms peak and pass.',
      'Stay until breathing normalizes; escalate if chest pain or fainting occurs.',
    ],
  },
  {
    disease: 'Acute Chest Pain / Palpitations',
    cat: 'breathing_chest',
    phrases: [
      'chest pain tightness', 'heart racing palpitations', 'pain radiating to arm jaw',
      'crushing chest discomfort', 'sudden chest pressure', 'irregular fast heartbeat',
    ],
    steps: [
      'Have the student sit or rest immediately in a comfortable semi-upright position.',
      'Call Campus Ambulance / 108 without delay—treat unexplained chest pain as urgent.',
      'Loosen tight clothing and monitor pulse, breathing, sweating, and consciousness.',
      'Do NOT allow them to walk to the clinic; bring medical help to them.',
    ],
  },
  {
    disease: 'Chemical Fume / Smoke Inhalation',
    cat: 'breathing_chest',
    phrases: [
      'inhaled chemical fumes lab', 'coughing after smoke exposure', 'ammonia chlorine gas breath',
      'lab fume inhalation', 'throat burning smoke', 'toxic vapor breathing trouble',
    ],
    steps: [
      'Move the student immediately into fresh outdoor air away from the lab/smoke source.',
      'Loosen tight clothing and seat them upright; monitor breathing closely.',
      'Note the exact chemical name/SDS if from a lab for medical responders.',
      'Escort to Medical Center or call 108 if coughing, hoarseness, or wheezing persists.',
    ],
  },
  {
    disease: 'Sore Throat / Acute Pharyngitis',
    cat: 'breathing_chest',
    phrases: [
      'severe sore throat painful swallow', 'tonsils swollen throat pain', 'scratchy throat fever',
      'pharyngitis pain', 'difficulty swallowing throat', 'red inflamed throat',
    ],
    steps: [
      'Offer warm water or warm saline gargles if available and comfortable.',
      'Check temperature and ask about fever, cough, or difficulty breathing.',
      'Advise rest, hydration, and mask use to prevent hostel spread.',
      'Refer to Campus Clinic for throat exam (rule out strep throat).',
    ],
  },
  {
    disease: 'Common Cold / Viral Upper Respiratory Infection',
    cat: 'breathing_chest',
    phrases: [
      'runny nose sneezing cold', 'nasal congestion cough', 'viral cold symptoms',
      'blocked nose mild fever', 'cough and cold', 'upper respiratory infection',
    ],
    steps: [
      'Ensure hydration with warm fluids and rest in a ventilated room.',
      'Provide a mask if in shared hostel or classroom spaces.',
      'Monitor for high fever, chest pain, or shortness of breath.',
      'Visit Campus Clinic for symptomatic relief if symptoms worsen after 3 days.',
    ],
  },
  {
    disease: 'Acute Bronchitis / Persistent Cough',
    cat: 'breathing_chest',
    phrases: [
      'persistent wet cough chest', 'bronchitis coughing phlegm', 'deep chesty cough',
      'coughing non stop', 'wheezing cough', 'chest congestion cough',
    ],
    steps: [
      'Seat the student comfortably and offer warm water to soothe airway irritation.',
      'Check respiratory rate and ask about fever or shortness of breath.',
      'Avoid exposure to cold drafts, smoke, or dust.',
      'Schedule Campus Clinic evaluation for lung auscultation.',
    ],
  },
  {
    disease: 'Allergic Rhinitis / Severe Sinus Congestion',
    cat: 'breathing_chest',
    phrases: [
      'allergic sneezing watery eyes', 'sinus headache congestion', 'dust allergy nose',
      'pollen allergy sneezing', 'blocked sinuses', 'allergic nasal flare',
    ],
    steps: [
      'Move away from dust, pollen, or strong scents into a clean indoor area.',
      'Offer clean water and tissues; avoid rubbing eyes.',
      'Check for any wheezing or throat tightness (escalate if present).',
      'Refer to Campus Clinic for appropriate antihistamine/nasal care.',
    ],
  },
  {
    disease: 'Exercise-Induced Dyspnea (Shortness of Breath)',
    cat: 'breathing_chest',
    phrases: [
      'out of breath after running', 'cannot catch breath sports', 'exercise induced breathing trouble',
      'winded on track', 'short of breath football', 'heavy breathing after workout',
    ],
    steps: [
      'Stop physical activity immediately and sit upright with hands on knees or leaning forward.',
      'Move to shade/cool air and guide slow nasal inhalation, pursed-lip exhalation.',
      'Offer small sips of water once breathing slows.',
      'If wheezing, chest pain, or dizziness continues >5 min, escalate to Medical Center.',
    ],
  },
  {
    disease: 'Pleuritic Chest Discomfort / Cough Strain',
    cat: 'breathing_chest',
    phrases: [
      'sharp chest pain when breathing', 'rib pain after coughing', 'pain on deep breath',
      'chest soreness breathing', 'pleuritic pain', 'side chest ache',
    ],
    steps: [
      'Have the student rest seated and avoid deep exertion.',
      'Assess for fever, shortness of breath, or recent trauma.',
      'Because sharp chest pain can indicate serious lung/cardiac issues, escalate promptly.',
      'Arrange transport to Campus Health Center or hospital for evaluation.',
    ],
  },

  // 4. fracture_injury (10 conditions)
  {
    disease: 'Ankle Sprain / Twisted Ankle',
    cat: 'fracture_injury',
    phrases: [
      'twisted ankle swollen', 'ankle sprain sports', 'rolled ankle cannot walk',
      'painful ankle after stairs', 'sprained ankle swelling', 'ankle injury basketball',
    ],
    steps: [
      'Stop weight-bearing immediately and help the student sit or lie down.',
      'Apply RICE: Rest, Ice/cold pack wrapped in cloth (15–20 min), gentle Compression wrap, Elevation.',
      'Do NOT massage or force rotation of the joint.',
      'If unable to bear weight for 4 steps or bone tenderness exists, escort for X-ray.',
    ],
  },
  {
    disease: 'Suspected Limb Fracture (Arm / Wrist / Leg)',
    cat: 'fracture_injury',
    phrases: [
      'suspected broken bone fracture', 'wrist deformed painful fall', 'fractured arm leg',
      'heard a snap bone pain', 'cannot move arm after fall', 'bone fracture swelling',
    ],
    steps: [
      'Immobilize the limb in the exact position found using a padded splint or sling.',
      'Do NOT attempt to straighten or push back any deformed bone.',
      'Remove rings/watches and check fingers/toes below injury for warmth and sensation.',
      'Arrange stretcher/medical transport to hospital for X-ray.',
    ],
  },
  {
    disease: 'Head Injury / Suspected Concussion',
    cat: 'fracture_injury',
    phrases: [
      'hit head dizzy confused', 'concussion sports collision', 'head trauma nausea',
      'bumped head blurry vision', 'concussion symptoms', 'head injury fall',
    ],
    steps: [
      'Keep the student still and seated/lying with head and neck supported.',
      'Check for red flags: loss of consciousness, vomiting, slurred speech, confusion, unequal pupils.',
      'If any red flag is present, call 108 immediately and do NOT move neck.',
      'Even if mild, prohibit return to sports/classes and escort for medical observation.',
    ],
  },
  {
    disease: 'Suspected Neck or Spine Injury',
    cat: 'fracture_injury',
    phrases: [
      'neck pain back pain after fall', 'fell from bunk bed spine', 'tingling numbness limbs fall',
      'spinal injury suspected', 'cannot move neck after accident', 'severe back trauma',
    ],
    steps: [
      'Do NOT move, lift, or turn the student unless in immediate life-threatening danger.',
      'Hold head and neck still in neutral alignment using both hands until paramedics arrive.',
      'Call Campus Ambulance / 108 immediately for spinal board evacuation.',
      'Reassure the student and keep them warm without shifting their posture.',
    ],
  },
  {
    disease: 'Shoulder / Finger Dislocation',
    cat: 'fracture_injury',
    phrases: [
      'shoulder popped out dislocated', 'dislocated finger sports', 'joint out of socket',
      'cannot lift arm shoulder injury', 'bent dislocated finger', 'shoulder dislocation',
    ],
    steps: [
      'Support the arm/joint in the most comfortable position using a sling or padding.',
      'NEVER attempt to pop or force the joint back into place.',
      'Apply a wrapped cold pack to reduce swelling and pain.',
      'Transport to Medical Center / hospital for safe medical reduction.',
    ],
  },
  {
    disease: 'Muscle Cramp / Acute Strain',
    cat: 'fracture_injury',
    phrases: [
      'severe calf cramp sports', 'hamstring pull strain', 'muscle spasm thigh',
      'charlie horse leg cramp', 'pulled muscle running', 'sudden muscle tear pain',
    ],
    steps: [
      'Stop activity and gently stretch/relax the cramped muscle without forcing.',
      'For acute strain/tear, apply wrapped cold pack for 15 minutes and elevate.',
      'Provide water/ORS if cramping is linked to sweat loss.',
      'Avoid vigorous massage on a suspected muscle tear; refer to Clinic if walking is painful.',
    ],
  },
  {
    disease: 'Knee Injury / Ligament Sprain',
    cat: 'fracture_injury',
    phrases: [
      'knee twisted swollen football', 'painful knee cannot bend', 'patella kneecap injury',
      'knee ligament sprain', 'knee gave way sports', 'swollen knee fall',
    ],
    steps: [
      'Keep the student off the leg and support the knee in a comfortable slightly bent position.',
      'Apply wrapped cold pack for 15–20 minutes and elevate the leg.',
      'Do NOT force the knee straight if it is locked.',
      'Use wheelchair/stretcher transport to Campus Medical Center for assessment.',
    ],
  },
  {
    disease: 'Lower Back Spasm / Acute Strain',
    cat: 'fracture_injury',
    phrases: [
      'sudden lower back pain lifting', 'back muscle spasm', 'cannot stand straight backache',
      'pulled back gym', 'acute lumbar strain', 'stiff painful back',
    ],
    steps: [
      'Help the student lie on a firm flat surface with knees slightly bent (pillow under knees).',
      'Check for numbness, tingling in legs, or loss of bladder control (red flags -> urgent 108).',
      'Apply a wrapped cold pack for acute onset pain.',
      'Arrange assisted transport to Campus Clinic for evaluation.',
    ],
  },
  {
    disease: 'Wrist Sprain / Repetitive Strain',
    cat: 'fracture_injury',
    phrases: [
      'wrist pain after fall', 'sprained wrist swollen', 'painful wrist typing',
      'wrist injury handball', 'tender wrist joint', 'wrist strain',
    ],
    steps: [
      'Rest the wrist and remove any watch or bracelet immediately.',
      'Apply a wrapped cold pack for 15 minutes and support in a forearm sling.',
      'Check thumb/base tenderness (snuffbox tenderness requires X-ray to rule out scaphoid fracture).',
      'Escort to Campus Clinic for splinting and exam.',
    ],
  },
  {
    disease: 'Rib Bruise / Contusion',
    cat: 'fracture_injury',
    phrases: [
      'bruised ribs hit chest', 'rib pain after collision', 'painful ribs laughing',
      'chest wall bruise sports', 'rib contusion', 'tender ribs fall',
    ],
    steps: [
      'Have the student sit upright and take slow, gentle breaths (avoid shallow breathing).',
      'Apply a wrapped cold pack over the bruised area; do NOT tightly wrap/bind the chest.',
      'Check for shortness of breath, coughing blood, or dizziness.',
      'Refer to Medical Center to rule out rib fracture or internal injury.',
    ],
  },

  // 5. burn_heat_poison (10 conditions)
  {
    disease: 'Thermal Burn (Hot Water / Kettle / Iron)',
    cat: 'burn_heat_poison',
    phrases: [
      'burned hand hot water kettle', 'scald burn hot tea', 'iron burn skin blister',
      'thermal burn hostel', 'blistered burn arm', 'hot oil burn',
    ],
    steps: [
      'Cool the burn immediately under cool (not ice-cold) running tap water for 15–20 minutes.',
      'Remove rings, watches, or non-sticking clothing near the burn before swelling starts.',
      'Do NOT apply toothpaste, butter, oil, ice, or pop blisters.',
      'Cover loosely with sterile non-stick dressing or clean cling film and escort to Medical Center.',
    ],
  },
  {
    disease: 'Chemical Burn / Lab Acid-Alkali Splash',
    cat: 'burn_heat_poison',
    phrases: [
      'acid splash skin lab', 'chemical burn hand', 'alkali spill chemistry lab',
      'burning skin chemical', 'reagent spill burn', 'lab chemical splash',
    ],
    steps: [
      'Wear gloves and flush the affected skin continuously with copious running water for at least 20 minutes.',
      'Remove contaminated clothing/shoes carefully while flushing.',
      'Do NOT attempt to neutralize acid with alkali (or vice versa)—water dilution is safest.',
      'Identify the chemical name/SDS and transport immediately to Medical Center.',
    ],
  },
  {
    disease: 'Chemical Splash / Foreign Body in Eye',
    cat: 'burn_heat_poison',
    phrases: [
      'chemical in eye burning', 'acid splash eye lab', 'dust particle stuck in eye',
      'eye burning redness', 'foreign body eye', 'cannot open eye pain',
    ],
    steps: [
      'Do NOT rub the eye. Use the eye-wash station or clean running water immediately.',
      'Hold eyelids open and flush from inner corner outward for 15–20 minutes.',
      'Remove contact lenses gently if possible while flushing.',
      'Cover loosely with sterile pad (do not press) and escort urgently to eye doctor/Medical Center.',
    ],
  },
  {
    disease: 'Electrical Shock / Burn',
    cat: 'burn_heat_poison',
    phrases: [
      'electric shock socket', 'electrocuted lab equipment', 'electrical burn hand',
      'shocked by exposed wire', 'tingling after electric shock', 'electrical injury',
    ],
    steps: [
      'Do NOT touch the person until the power source is switched OFF or unplugged safely.',
      'Check responsiveness and breathing; if unresponsive, call 108 and start CPR immediately.',
      'Cool any visible entry/exit skin burns with clean water and cover with sterile dressing.',
      'ALL electrical shock victims need hospital ECG monitoring even if they feel fine.',
    ],
  },
  {
    disease: 'Heat Exhaustion / Heatstroke',
    cat: 'burn_heat_poison',
    phrases: [
      'heatstroke hot skin confused', 'heat exhaustion dizzy sweating', 'collapsed in sun parade',
      'dehydrated overheating', 'sunstroke symptoms', 'high body temp sun',
    ],
    steps: [
      'Move the student immediately into shade or an air-conditioned/fan-cooled room.',
      'Remove excess outer clothing and cool rapidly: wet towels on neck, armpits, groin, and fan.',
      'If fully alert, give small sips of ORS/cool water; if confused or vomiting, call 108 (heatstroke).',
      'Monitor temperature and consciousness until medical staff take over.',
    ],
  },
  {
    disease: 'Severe Dehydration / Electrolyte Loss',
    cat: 'burn_heat_poison',
    phrases: [
      'severely dehydrated dizzy', 'dry mouth dark urine weak', 'dehydration after sports',
      'weakness fluid loss', 'heat dehydration', 'needs ors fluids',
    ],
    steps: [
      'Move to a cool shaded spot and have the student sit or lie down.',
      'Give small, frequent sips of Oral Rehydration Solution (ORS) or water.',
      'Avoid caffeinated energy drinks or carbonated sodas.',
      'If unable to keep fluids down or dizzy when standing, escort to Clinic for IV fluids.',
    ],
  },
  {
    disease: 'Food Poisoning / Acute Gastroenteritis',
    cat: 'burn_heat_poison',
    phrases: [
      'food poisoning vomiting diarrhea', 'stomach cramps after mess food', 'nausea watery stool',
      'acute gastroenteritis', 'vomiting repeatedly', 'upset stomach food',
    ],
    steps: [
      'Rest the student in a comfortable area with a basin and clean water nearby.',
      'Once vomiting pauses for 20–30 minutes, give small sips of ORS every 5 minutes.',
      'Watch for red flags: blood in stool, high fever, severe abdominal pain, or inability to keep fluids.',
      'Report suspected mess/canteen cluster to Campus Medical Officer.',
    ],
  },
  {
    disease: 'Insect Sting / Bee or Wasp Bite',
    cat: 'burn_heat_poison',
    phrases: [
      'bee sting swelling pain', 'wasp sting campus garden', 'hornet bite redness',
      'insect bite itching', 'stinger stuck in skin', 'allergic insect sting',
    ],
    steps: [
      'Scrape out any visible stinger sideways with a flat card edge (do not squeeze venom sac).',
      'Wash the site with soap and water and apply a wrapped cold pack for 15 minutes.',
      'Watch closely for 30 minutes for anaphylaxis signs (throat tightness, hives, dizziness).',
      'If breathing trouble or facial swelling occurs, call 108 immediately.',
    ],
  },
  {
    disease: 'Dog / Animal Bite or Scratch',
    cat: 'burn_heat_poison',
    phrases: [
      'stray dog bite campus', 'bitten by dog bleeding', 'cat scratch wound',
      'monkey bite campus', 'animal bite rabies risk', 'dog bit leg',
    ],
    steps: [
      'Wash the bite/scratch thoroughly under running water with soap for at least 15 minutes.',
      'Apply antiseptic (povidone-iodine) and control bleeding with sterile gauze; do NOT tightly suture.',
      'Escort to Medical Center immediately for rabies post-exposure vaccination & tetanus shot.',
      'Note the animal location/description for campus security monitoring.',
    ],
  },
  {
    disease: 'Snake Bite (Campus Perimeter / Garden)',
    cat: 'burn_heat_poison',
    phrases: [
      'snake bite leg garden', 'bitten by snake hostel', 'two fang marks swelling',
      'snakebite emergency', 'painful bite near bushes', 'venomous bite suspected',
    ],
    steps: [
      'Keep the student completely calm and STILL—movement spreads venom faster.',
      'Call Campus Ambulance / 108 immediately for hospital anti-venom.',
      'Immobilize the bitten limb below heart level with a loose splint; remove rings/shoes.',
      'Do NOT cut the wound, suck venom, apply a tight tourniquet, or use ice.',
    ],
  },

  // 6. fever_infection_pain (10 conditions)
  {
    disease: 'High Fever / Viral Pyrexia',
    cat: 'fever_infection_pain',
    phrases: [
      'high fever chills shivering', 'temperature 102 fever', 'body ache high fever',
      'viral fever hostel', 'hot forehead feverish', 'fever and weakness',
    ],
    steps: [
      'Check temperature if thermometer is available and move student to a ventilated room.',
      'Apply tepid (lukewarm, NOT ice-cold) wet sponge cloths to forehead and limbs.',
      'Encourage fluid intake (water, ORS) and light cotton clothing.',
      'Escort to Campus Clinic for evaluation and safe antipyretic dosing.',
    ],
  },
  {
    disease: 'Dengue-Like Fever / Vector-Borne Illness',
    cat: 'fever_infection_pain',
    phrases: [
      'high fever behind eyes pain', 'joint pain rash fever', 'suspected dengue fever',
      'breakbone fever symptoms', 'fever with skin rash', 'mosquito fever weakness',
    ],
    steps: [
      'Keep the student hydrated with ORS, coconut water, and fluids.',
      'WARNING: Do NOT give aspirin or ibuprofen (NSAIDs increase bleeding risk in dengue).',
      'Watch for warning signs: persistent vomiting, abdominal pain, gum/nose bleeding, lethargy.',
      'Escort to Campus Clinic / hospital for CBC & dengue NS1 testing.',
    ],
  },
  {
    disease: 'Migraine / Severe Headache',
    cat: 'fever_infection_pain',
    phrases: [
      'severe migraine headache', 'throbbing one side headache', 'light sensitivity nausea headache',
      'exam headache blurry vision', 'cluster headache', 'intense head pain',
    ],
    steps: [
      'Move the student to a quiet, dimly lit room away from screens and bright lights.',
      'Apply a cool compress on the forehead or back of neck and offer water.',
      'Check for red flags: sudden "thunderclap" onset, stiff neck, fever, or weakness (call 108).',
      'Refer to Campus Clinic for prescribed migraine relief if needed.',
    ],
  },
  {
    disease: 'Vertigo / Dizziness / Motion Sickness',
    cat: 'fever_infection_pain',
    phrases: [
      'room spinning vertigo', 'dizzy nauseous balance loss', 'lightheaded walking',
      'vertigo attack', 'spinning sensation', 'unsteady dizzy student',
    ],
    steps: [
      'Have the student sit or lie down immediately with eyes focused on a fixed point.',
      'Avoid sudden head movements and offer small sips of water.',
      'Check for stroke red flags: slurred speech, facial droop, arm weakness, double vision.',
      'Escort to Campus Clinic once steady enough to move safely.',
    ],
  },
  {
    disease: 'Acute Gastritis / Acid Reflux / Stomach Cramps',
    cat: 'fever_infection_pain',
    phrases: [
      'burning stomach pain acidity', 'gastritis nausea cramps', 'heartburn chest burning',
      'stomach ache skipped meals', 'acid reflux pain', 'upper abdominal pain',
    ],
    steps: [
      'Have the student sit upright (do not lie flat immediately) and loosen tight waistbands.',
      'Offer small sips of plain cool water; avoid spicy, acidic, or caffeinated drinks.',
      'Distinguish from cardiac chest pain—escalate if pain radiates or causes sweating/breathlessness.',
      'Refer to Campus Clinic for antacid/gastritis evaluation.',
    ],
  },
  {
    disease: 'Conjunctivitis (Pink Eye)',
    cat: 'fever_infection_pain',
    phrases: [
      'red itchy watery eye', 'pink eye discharge', 'conjunctivitis hostel',
      'eyelids stuck morning', 'swollen red eye infection', 'eye irritation discharge',
    ],
    steps: [
      'Advise the student NOT to rub the eye and to wash hands thoroughly.',
      'Remove contact lenses immediately and avoid sharing towels or pillows.',
      'Gently wipe discharge from inner to outer corner with clean damp gauze.',
      'Refer to Campus Clinic for proper eye drops and hostel hygiene guidance.',
    ],
  },
  {
    disease: 'Urinary Tract Infection (UTI)',
    cat: 'fever_infection_pain',
    phrases: [
      'burning urination frequent', 'uti lower abdominal pain', 'painful urination fever',
      'urinary infection symptoms', 'flank pain urination', 'cloudy urine discomfort',
    ],
    steps: [
      'Encourage increased plain water intake to help flush the urinary tract.',
      'Check for fever, chills, or back/flank pain (possible kidney involvement—needs urgent care).',
      'Escort privately to Campus Health Center for urine test and targeted antibiotics.',
    ],
  },
  {
    disease: 'Toothache / Dental Abscess',
    cat: 'fever_infection_pain',
    phrases: [
      'severe toothache swollen jaw', 'dental abscess pain', 'wisdom tooth pain swelling',
      'gum swelling tooth pain', 'throbbing toothache', 'cheek swollen tooth',
    ],
    steps: [
      'Rinse mouth gently with warm salt water to soothe gums and clear debris.',
      'Apply a wrapped cold pack externally on the cheek for 15 minutes (never place aspirin on gum).',
      'Watch for fever or spreading facial/neck swelling (escalate urgently).',
      'Refer to Campus Clinic / dentist for infection management.',
    ],
  },
  {
    disease: 'Menstrual Cramps (Severe Dysmenorrhea)',
    cat: 'fever_infection_pain',
    phrases: [
      'severe period cramps dizzy', 'menstrual pain nausea', 'dysmenorrhea abdominal cramps',
      'period pain fainting', 'severe lower belly cramps', 'menstrual discomfort',
    ],
    steps: [
      'Provide a quiet private resting area and offer a warm water bottle/heating pad for lower abdomen.',
      'Offer warm water or ORS if nauseated or lightheaded.',
      'If accompanied by fainting, fever, or unusually heavy bleeding, escort to Campus Clinic.',
    ],
  },
  {
    disease: 'Acute Earache / Swimmer’s Ear',
    cat: 'fever_infection_pain',
    phrases: [
      'sharp earache pain', 'ear pain after swimming', 'blocked painful ear',
      'ear infection fever', 'ringing ear pain', 'otitis earache',
    ],
    steps: [
      'Keep the ear dry and do NOT insert cotton buds, pins, or unprescribed drops.',
      'Have the student sit upright and apply a warm or cool cloth gently against outer ear.',
      'Check for fever, dizziness, or fluid/pus discharge.',
      'Refer to Campus Clinic for otoscope exam.',
    ],
  },
];

// Deterministic PRNG for reproducible dataset generation
let seed = 42;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

function buildDataset() {
  const rows = [];
  let idCounter = 1;
  // 60 conditions * 75 variations = 4,500 rows
  for (const cond of CONDITIONS) {
    for (let i = 0; i < 75; i++) {
      const phrase = cond.phrases[i % cond.phrases.length];
      const loc = CAMPUS_LOCATIONS[(i + Math.floor(rand() * CAMPUS_LOCATIONS.length)) % CAMPUS_LOCATIONS.length];
      const prefix = ONSET_PREFIXES[(i + Math.floor(rand() * ONSET_PREFIXES.length)) % ONSET_PREFIXES.length];
      const variantType = i % 3;
      let query;
      if (variantType === 0) {
        query = `${prefix} ${phrase} ${loc}`;
      } else if (variantType === 1) {
        query = `${cond.disease.toLowerCase()} — ${phrase} ${loc}`;
      } else {
        query = `${phrase}, ${loc}, ${prefix.toLowerCase()} ${cond.disease.split('(')[0].trim().toLowerCase()}`;
      }
      rows.push({
        id: `CMP-${String(idCounter++).padStart(4, '0')}`,
        disease: cond.disease,
        cat: cond.cat,
        query,
        steps: cond.steps,
      });
    }
  }
  return rows;
}

function tokenize(text) {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
  const tokens = [...raw];
  for (let i = 0; i + 1 < raw.length; i++) {
    tokens.push(`${raw[i]} ${raw[i + 1]}`);
  }
  return tokens;
}

function vectorize(text, vocab, idf) {
  const tokens = tokenize(text);
  const counts = new Map();
  for (const t of tokens) {
    const idx = vocab[t];
    if (idx !== undefined) counts.set(idx, (counts.get(idx) || 0) + 1);
  }
  const vec = new Map();
  let normSq = 0;
  for (const [idx, tf] of counts) {
    const w = (1 + Math.log(tf)) * idf[idx];
    vec.set(idx, w);
    normSq += w * w;
  }
  const norm = Math.sqrt(normSq) || 1;
  for (const [idx, w] of vec) vec.set(idx, w / norm);
  return vec;
}

function main() {
  const t0 = Date.now();
  const rows = buildDataset();
  const dataDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const datasetPath = path.join(dataDir, 'campus_student_diseases.json');
  fs.writeFileSync(datasetPath, JSON.stringify({
    name: 'Suraksha Campus & Student Medical Dataset',
    total_rows: rows.length,
    total_conditions: CONDITIONS.length,
    categories: Object.keys(URGENCY_MAP),
    rows: rows.map(({ id, disease, cat, query }) => ({ id, disease, cat, query })),
  }));
  console.log(`Generated ${rows.length} campus medical cases across ${CONDITIONS.length} conditions -> ${datasetPath}`);

  // Stratified 80/20 split
  const byCat = new Map();
  for (const r of rows) {
    if (!byCat.has(r.cat)) byCat.set(r.cat, []);
    byCat.get(r.cat).push(r);
  }
  const train = [];
  const test = [];
  for (const [, list] of byCat) {
    // Shuffle deterministically
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    const split = Math.floor(list.length * 0.8);
    train.push(...list.slice(0, split));
    test.push(...list.slice(split));
  }

  // Build vocabulary (max 1500 terms by document frequency)
  const df = new Map();
  for (const r of train) {
    const seen = new Set(tokenize(r.query));
    for (const t of seen) df.set(t, (df.get(t) || 0) + 1);
  }
  const sortedTerms = [...df.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 1500);

  const vocab = {};
  const idf = [];
  const N = train.length;
  sortedTerms.forEach(([term, docFreq], idx) => {
    vocab[term] = idx;
    idf.push(Number((Math.log((1 + N) / (1 + docFreq)) + 1).toFixed(5)));
  });

  const categories = Object.keys(URGENCY_MAP);
  const catIndex = Object.fromEntries(categories.map((c, i) => [c, i]));
  const numClasses = categories.length;
  const numFeatures = idf.length;

  const trainVecs = train.map((r) => ({ vec: vectorize(r.query, vocab, idf), y: catIndex[r.cat] }));
  const testVecs = test.map((r) => ({ vec: vectorize(r.query, vocab, idf), y: catIndex[r.cat] }));

  // Train Multinomial Logistic Regression (Softmax + L2)
  const coef = Array.from({ length: numClasses }, () => new Float64Array(numFeatures));
  const intercept = new Float64Array(numClasses);
  const lr = 0.6;
  const reg = 1e-4;
  const epochs = 35;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = Array.from({ length: numClasses }, () => new Float64Array(numFeatures));
    const gradB = new Float64Array(numClasses);

    for (const sample of trainVecs) {
      const logits = new Float64Array(numClasses);
      let maxLogit = -Infinity;
      for (let c = 0; c < numClasses; c++) {
        let s = intercept[c];
        const row = coef[c];
        for (const [idx, w] of sample.vec) s += row[idx] * w;
        logits[c] = s;
        if (s > maxLogit) maxLogit = s;
      }
      let sumExp = 0;
      const probs = new Float64Array(numClasses);
      for (let c = 0; c < numClasses; c++) {
        probs[c] = Math.exp(logits[c] - maxLogit);
        sumExp += probs[c];
      }
      for (let c = 0; c < numClasses; c++) {
        const err = probs[c] / sumExp - (c === sample.y ? 1 : 0);
        gradB[c] += err;
        const gRow = gradW[c];
        for (const [idx, w] of sample.vec) gRow[idx] += err * w;
      }
    }

    const invN = 1 / trainVecs.length;
    for (let c = 0; c < numClasses; c++) {
      intercept[c] -= lr * gradB[c] * invN;
      const row = coef[c];
      const gRow = gradW[c];
      for (let j = 0; j < numFeatures; j++) {
        row[j] -= lr * (gRow[j] * invN + reg * row[j]);
      }
    }
  }

  // Evaluate on test set
  let correct = 0;
  for (const sample of testVecs) {
    let bestC = 0;
    let bestScore = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      let s = intercept[c];
      const row = coef[c];
      for (const [idx, w] of sample.vec) s += row[idx] * w;
      if (s > bestScore) {
        bestScore = s;
        bestC = c;
      }
    }
    if (bestC === sample.y) correct++;
  }
  const accuracy = correct / testVecs.length;
  console.log(`Train: ${trainVecs.length}, Test: ${testVecs.length}, Vocab: ${numFeatures}`);
  console.log(`Test Accuracy: ${(accuracy * 100).toFixed(2)}%`);

  // Build exemplar bank: 3 representative symptom vectors per disease (180 total)
  const exemplars = [];
  for (const cond of CONDITIONS) {
    const sampleQueries = [
      `${cond.disease} ${cond.phrases[0]} ${cond.phrases[1]}`,
      `${cond.phrases[2]} ${cond.phrases[3]}`,
      `${cond.phrases[4]} ${cond.phrases[5]}`,
    ];
    for (const q of sampleQueries) {
      const vec = vectorize(q, vocab, idf);
      const idx = [];
      const val = [];
      for (const [k, v] of vec) {
        idx.push(k);
        val.push(Number(v.toFixed(4)));
      }
      exemplars.push({
        cat: cond.cat,
        disease: cond.disease,
        q,
        steps: cond.steps,
        idx,
        val,
      });
    }
  }

  const modelsDir = path.join(__dirname, '..', 'models');
  fs.mkdirSync(modelsDir, { recursive: true });
  const outPath = path.join(modelsDir, 'medical_assistant.json');
  fs.writeFileSync(outPath, JSON.stringify({
    version: 2,
    dataset: 'Suraksha Campus & Student Medical Dataset (4,500 cases / 60 conditions)',
    total_cases: rows.length,
    total_conditions: CONDITIONS.length,
    accuracy: Number(accuracy.toFixed(4)),
    categories,
    urgency_map: URGENCY_MAP,
    vocab,
    idf,
    coef: coef.map((row) => Array.from(row, (w) => Number(w.toFixed(5)))),
    intercept: Array.from(intercept, (b) => Number(b.toFixed(5))),
    exemplars,
  }));
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Saved ${outPath} (${sizeKb} KB) in ${Date.now() - t0} ms`);
}

main();
