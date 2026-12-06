document.addEventListener('DOMContentLoaded', () => {
  const entrySplashModal = document.getElementById('entrySplashModal');
  const closeSplashBtn = document.getElementById('closeSplashBtn');
  if (closeSplashBtn && entrySplashModal) {
    closeSplashBtn.addEventListener('click', () => {
      entrySplashModal.classList.add('hidden');
    });
  }

  const STORAGE_KEY = 'wazna_calendar_v5';
  const GEMINI_KEY_STORAGE = 'wazna_gemini_api_key_v1';
  const GEMINI_MODEL = 'gemini-3.8-flash';

  function toArabicDigits(value) {
    const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(value)
      .replace(/\./g, ',')
      .replace(/\d/g, (d) => map[Number(d)]);
  }

  function formatArabicInt(num) {
    return toArabicDigits(Math.round(num).toLocaleString('en-US'));
  }

  const ARABIC_DAYS = [
    'الأحد',
    'الإثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت'
  ];

  const ARABIC_MONTHS = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر'
  ];

  function getLocalDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatFullArabicDate(key, todayKey) {
    const d = parseDateKey(key);
    const dayName = ARABIC_DAYS[d.getDay()];
    const dayNum = toArabicDigits(d.getDate());
    const monthName = ARABIC_MONTHS[d.getMonth()];
    const prefix = key === todayKey ? 'اليوم · ' : '';
    return `${prefix}يوم ${dayName}، ${dayNum} ${monthName}`;
  }

  const GOAL_NAMES = {
    loss: 'خطة نزول الوزن',
    maintain: 'خطة المحافظة على الوزن',
    gain: 'خطة زيادة الوزن'
  };

  const TRAINING_NAMES = {
    resistance: 'مقاومة وحديد',
    cardio: 'لياقة وكارديو',
    nutrition: 'غذائي فقط'
  };

  const todayDate = new Date();
  const todayKey = getLocalDateKey(todayDate);

  let state = {
    setupComplete: false,
    guideDismissed: false,
    name: '',
    startWeight: 88.0,
    planBaseWeight: 88.0,
    currentWeight: 88.0,
    targetWeight: 75.0,
    age: 24,
    height: 170,
    gender: 'male',
    activity: 1.55,
    goal: 'loss',
    training: 'resistance',
    calorieAdjustment: 0,
    stepsAdjustment: 0,
    maintainCalories: 2833,
    dailyTargetCalories: 2383,
    protein: 176,
    carbs: 268,
    fats: 66,
    targetWaterLiters: 3.4,
    targetSteps: 10000,
    targetSleepHours: 8,
    dailyLogs: {},
    weightHistory: []
  };

  let selectedDateKey = todayKey;
  let shouldScrollDatesToEnd = true;
  let coachHoldAdjustment = false;
  let coachChatHistory = [];

  const COACH_QUESTIONS = [
    { id: 'calories', label: 'وش معنى السعرات؟' },
    { id: 'split', label: 'كم آكل وكيف أقسم يومي؟' },
    { id: 'macros', label: 'وش البروتين والكارب والدهون؟' },
    { id: 'habits', label: 'ليش الماء والخطوات والنوم؟' },
    { id: 'weigh', label: 'متى أسجل وزني؟' },
    { id: 'plateau', label: 'إذا ثبت وزني وش أسوي؟' },
    { id: 'week', label: 'وش خطة الأسبوع الجاي؟' }
  ];

  try {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('wazna_smart_progress_v4');
    if (saved) {
      const parsed = JSON.parse(saved);
      state = { ...state, ...parsed };
      if (!state.planBaseWeight) {
        state.planBaseWeight = state.startWeight || state.currentWeight;
      }
      if (!state.dailyLogs) {
        state.dailyLogs = {};
      }
      if (
        !state.dailyLogs[todayKey] &&
        ((parsed.meals && parsed.meals.length > 0) ||
          parsed.loggedWaterLiters > 0 ||
          parsed.loggedSteps > 0 ||
          parsed.loggedSleepHours > 0)
      ) {
        state.dailyLogs[todayKey] = {
          waterLiters: parsed.loggedWaterLiters || 0,
          steps: parsed.loggedSteps || 0,
          sleepHours: parsed.loggedSleepHours || 0,
          meals: parsed.meals || []
        };
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }

  function getSavedGeminiKey() {
    try {
      return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
    } catch {
      return '';
    }
  }

  function setSavedGeminiKey(key) {
    try {
      const cleaned = String(key || '').trim();
      if (cleaned) {
        localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
      } else {
        localStorage.removeItem(GEMINI_KEY_STORAGE);
      }
    } catch {
      // تجاهل أخطاء التخزين المحلي في المتصفحات المقيدة
    }
  }

  function getDayLog(dateKey) {
    if (!state.dailyLogs[dateKey]) {
      state.dailyLogs[dateKey] = {
        waterLiters: 0,
        steps: 0,
        sleepHours: 0,
        meals: []
      };
    }
    return state.dailyLogs[dateKey];
  }

  function getDayCalories(dateKey) {
    const log = state.dailyLogs[dateKey];
    if (!log || !log.meals) return 0;
    return log.meals.reduce((sum, m) => sum + (Number(m.calories) || 0), 0);
  }

  function getWeeklyCalories(dateKey) {
    const d = parseDateKey(dateKey);
    const dayOfWeek = d.getDay();
    const sunday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dayOfWeek);
    let total = 0;

    for (let i = 0; i < 7; i++) {
      const current = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
      total += getDayCalories(getLocalDateKey(current));
    }

    return total;
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function recalculatePlanTargets() {
    const baseWeight = state.planBaseWeight || state.currentWeight;
    const baseBMR = 10 * baseWeight + 6.25 * state.height - 5 * state.age;
    const bmr = state.gender === 'male' ? baseBMR + 5 : baseBMR - 161;
    const maintain = Math.round(bmr * state.activity);
    const loss = Math.max(1200, maintain - 450);
    const gain = maintain + 350;

    state.maintainCalories = maintain;

    let baseTargetCal = maintain;
    if (state.goal === 'loss') baseTargetCal = loss;
    if (state.goal === 'gain') baseTargetCal = gain;

    const targetCal = Math.max(1200, baseTargetCal + (state.calorieAdjustment || 0));

    const proteinFactor = state.training === 'resistance' ? 2.0 : state.training === 'cardio' ? 1.7 : 1.5;
    const protein = Math.round(baseWeight * proteinFactor);
    const fats = Math.round((targetCal * 0.25) / 9);
    const carbs = Math.max(50, Math.round((targetCal - protein * 4 - fats * 9) / 4));

    state.dailyTargetCalories = targetCal;
    state.protein = protein;
    state.carbs = carbs;
    state.fats = fats;

    const activityBonus = state.activity >= 1.55 ? 0.3 : 0;
    state.targetWaterLiters = Number((baseWeight * 0.035 + activityBonus).toFixed(1));

    let baseSteps = 8000;
    if (state.goal === 'loss') {
      baseSteps = state.activity >= 1.55 ? 10000 : 8500;
    } else if (state.goal === 'gain') {
      baseSteps = 7500;
    }
    state.targetSteps = Math.max(4000, baseSteps + (state.stepsAdjustment || 0));

    state.targetSleepHours = state.age <= 25 || state.training === 'resistance' ? 8 : 7.5;

    return { maintain, loss, gain };
  }

  function fillList(el, items) {
    if (!el) return;
    el.replaceChildren();
    items.forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      el.appendChild(li);
    });
  }

  function calorieMeaningLead() {
    const cal = state.dailyTargetCalories;
    const maintain = state.maintainCalories;
    const gap = Math.abs(cal - maintain);
    const who = state.name ? `يا ${state.name}، ` : '';
    let goalLine = 'هذي نفس طاقة حرقك، عشان وزنك يثبت.';
    if (state.goal === 'loss') {
      goalLine = `جسمك يحرق حوالي ${formatArabicInt(maintain)} سعرة، وخطتك أقل بـ ${formatArabicInt(gap)} عشان الدهون تنزل بهدوء.`;
    } else if (state.goal === 'gain') {
      goalLine = `جسمك يحرق حوالي ${formatArabicInt(maintain)} سعرة، وخطتك أعلى بـ ${formatArabicInt(gap)} عشان تبني وزن.`;
    }
    return `${who}السعرة هي وحدة طاقة الأكل، مو نوع أكل. خطتك ${formatArabicInt(cal)} سعرة لكل اليوم، مو لكل وجبة. ${goalLine}`;
  }

  function getRecentStats() {
    const rows = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - i);
      const key = getLocalDateKey(d);
      const log = state.dailyLogs[key];
      rows.push({
        calories: getDayCalories(key),
        water: log ? Number(log.waterLiters) || 0 : 0,
        steps: log ? Number(log.steps) || 0 : 0,
        sleep: log ? Number(log.sleepHours) || 0 : 0,
        meals: log && log.meals ? log.meals.length : 0
      });
    }
    const avg = (list, pick) => (list.length ? list.reduce((sum, row) => sum + pick(row), 0) / list.length : 0);
    const mealDays = rows.filter((row) => row.meals > 0);
    const waterDays = rows.filter((row) => row.water > 0);
    const stepDays = rows.filter((row) => row.steps > 0);
    const sleepDays = rows.filter((row) => row.sleep > 0);
    return {
      mealDays: mealDays.length,
      avgCal: avg(mealDays, (row) => row.calories),
      waterDays: waterDays.length,
      avgWater: avg(waterDays, (row) => row.water),
      stepDays: stepDays.length,
      avgSteps: avg(stepDays, (row) => row.steps),
      sleepDays: sleepDays.length,
      avgSleep: avg(sleepDays, (row) => row.sleep)
    };
  }

  function topFocusLine(stats) {
    const cal = state.dailyTargetCalories;
    if (stats.mealDays < 3) {
      return 'سجّل كل وجبة من شاشة وجباتي. بدون تسجيل ما نقدر نوجهك الأسبوع الجاي.';
    }
    if (state.goal !== 'gain' && stats.avgCal > cal * 1.1) {
      return `بالأيام المسجّلة أكلت حوالي ${formatArabicInt(stats.avgCal)} سعرة، أعلى من خطتك. صغّر النشويات في وجبة واحدة وثبّت الباقي.`;
    }
    if (stats.avgCal > 0 && stats.avgCal < cal * 0.75) {
      return `أكلك المسجّل أقل من خطتك. لا تنقص أكثر. كمّل إلى حوالي ${formatArabicInt(cal)} سعرة حتى ما يوقف تقدمك.`;
    }
    const bottles = Math.max(1, Math.round(state.targetWaterLiters / 0.5));
    if (stats.waterDays < 3 || stats.avgWater < state.targetWaterLiters * 0.7) {
      return `ركّز على الماء: ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر، حوالي ${toArabicDigits(bottles)} عبوات نص لتر. فرّقها على اليوم.`;
    }
    if (stats.stepDays < 3 || stats.avgSteps < state.targetSteps * 0.7) {
      return `ركّز على الخطوات: ${formatArabicInt(state.targetSteps)}. امشِ ١٠ دقايق بعد كل وجبة.`;
    }
    if (stats.sleepDays < 3 || stats.avgSleep + 0.5 < state.targetSleepHours) {
      return `ركّز على النوم: ${toArabicDigits(state.targetSleepHours)} ساعات. النوم الناقص يرفع جوعك ويصعّب الالتزام.`;
    }
    return `كمّل ماء ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر، و${formatArabicInt(state.targetSteps)} خطوة، ونوم ${toArabicDigits(state.targetSleepHours)} ساعات.`;
  }

  function kindFromChange(change) {
    if (Math.abs(change) <= 0.1) {
      return state.goal === 'maintain' ? 'onTrack' : 'plateau';
    }
    if (change < -0.1) return state.goal === 'gain' ? 'offTrack' : 'onTrack';
    return state.goal === 'gain' ? 'gainOnTrack' : 'offTrack';
  }

  function inferCoachKind() {
    const history = state.weightHistory || [];
    if (history.length < 2) return 'start';
    const last = Number(history[history.length - 1].weight);
    const prev = Number(history[history.length - 2].weight);
    return kindFromChange(Number((last - prev).toFixed(1)));
  }

  function buildWeekActions(kind) {
    const cal = state.dailyTargetCalories;
    const perMeal = Math.max(1, Math.round(cal / 3));
    const lines = [
      `كل يوم حوالي ${formatArabicInt(cal)} سعرة، مقسّمة ٣ وجبات، كل وجبة تقريباً ${formatArabicInt(perMeal)} سعرة.`
    ];
    lines.push(topFocusLine(getRecentStats()));
    if (kind === 'plateau') {
      if (coachHoldAdjustment) {
        lines.push(`تم تعديل خطتك. سعراتك الآن ${formatArabicInt(cal)} وخطواتك ${formatArabicInt(state.targetSteps)}. ثبّت هذا الأسبوع بدون تعديل ثاني.`);
      } else if ((state.calorieAdjustment || 0) !== 0 || (state.stepsAdjustment || 0) !== 0) {
        lines.push('عندك تعديل سابق. ثبّته، وإذا تبي تغيّر شيء زيادة فاختر زر واحد فقط وكمّل عليه ٧ أيام.');
      } else {
        lines.push('اختر تعديل واحد فقط من أزرار التقدم، وثبّته ٧ أيام. لا تغيّر الاثنين مع بعض.');
      }
    } else if (kind === 'start') {
      lines.push('هالأسبوع هدفك تتعود على الرقم والتسجيل، مو تكون مثالي كل يوم.');
    } else if (kind === 'onTrack' || kind === 'gainOnTrack') {
      lines.push('لا تغيّر السعرات هالأسبوع. الثبات على الرقم هو اللي يطلع النتيجة.');
    } else {
      lines.push('لا تقص السعرات ولا ترفعها اليوم. ارجع لنفس خطتك ٧ أيام، وبعدين نقرر.');
    }
    lines.push('بعد ٧ أيام زن نفسك الصباح بعد الحمام وقبل الأكل، وسجّله في تقدمي.');
    return lines;
  }

  function homeWeekLead(kind) {
    const meaning = calorieMeaningLead();
    if (kind === 'plateau') return `الوزن ثبت، وهذا طبيعي. ${meaning} اختر تعديل واحد فقط وثبّته أسبوع.`;
    if (kind === 'onTrack' || kind === 'gainOnTrack') return `تقدمك بالاتجاه الصح. ${meaning} كمّل نفس الخطة.`;
    if (kind === 'offTrack') return `الميزان تحرك عكس الهدف. غالباً ماء أو يوم أكل مختلف. ${meaning} ارجع لنفس الرقم ٧ أيام قبل أي تعديل.`;
    return meaning;
  }

  function renderStep2Coach() {
    const text = document.getElementById('step2CoachText');
    if (!text) return;
    text.textContent = calorieMeaningLead();
    const perMeal = Math.max(1, Math.round(state.dailyTargetCalories / 3));
    const bottles = Math.max(1, Math.round(state.targetWaterLiters / 0.5));
    fillList(document.getElementById('step2CoachPoints'), [
      `قسّم اليوم ٣ وجبات، كل وجبة حوالي ${formatArabicInt(perMeal)} سعرة.`,
      `البروتين ${formatArabicInt(state.protein)} جم: قطعة لحم أو دجاج أو بيض بكل وجبة عشان عضلك يثبت. الكارب طاقة يومك، والدهون جزء صغير ما تلغيها.`,
      `الماء ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر، يعني حوالي ${toArabicDigits(bottles)} عبوات نص لتر. الخطوات ${formatArabicInt(state.targetSteps)}، والنوم ${toArabicDigits(state.targetSleepHours)} ساعات.`
    ]);
  }

  function renderStep3Coach() {
    const el = document.getElementById('step3CoachText');
    if (!el) return;
    const targetVal = parseFloat(document.getElementById('targetWeightInput').value);
    const pace = parseFloat(document.getElementById('paceSelect').value) || 0.5;
    if (!targetVal || targetVal < 30) {
      el.textContent = 'اكتب الوزن اللي تبيه. المدة تحت تقدير. اللي يغيّر وزنك فعلياً هو التزامك بسعرات خطتك أسبوع بعد أسبوع، مو الوتيرة وحدها.';
      return;
    }
    const diff = Math.abs(state.currentWeight - targetVal);
    const weeks = Math.max(1, Math.ceil(diff / pace));
    el.textContent = `الفرق ${toArabicDigits(diff.toFixed(1))} كجم، والتقدير حوالي ${toArabicDigits(weeks)} أسبوع إذا مشيت بثبات. لا تغيّر السعرات كل ما الميزان تحرك يوم. زن مرة بالأسبوع، والمدرب يقول لك الأسبوع الجاي تكمل ولا تعدّل.`;
  }

  function renderMealsCoach() {
    const el = document.getElementById('mealsCoachText');
    if (!el) return;
    const consumed = getDayCalories(selectedDateKey);
    const cal = state.dailyTargetCalories;
    const remaining = Math.max(0, cal - consumed);
    if (consumed > cal) {
      el.textContent = `تجاوزت هدف اليوم بـ ${formatArabicInt(consumed - cal)} سعرة. ما تحتاج تجوّع نفسك بكرة. بكرة ارجع لـ ${formatArabicInt(cal)} سعرة وخل الوجبات أصغر.`;
      return;
    }
    el.textContent = `المتبقي ${formatArabicInt(remaining)} سعرة من أصل ${formatArabicInt(cal)}. هذا اللي تقدر تاكله لباقي اليوم، مو رقم زيادة فوق خطتك. كل ما تسجل وجبة ينقص الرقم.`;
  }

  function applyCoachWeek(kind) {
    fillList(document.getElementById('homeWeekList'), buildWeekActions(kind));
    fillList(document.getElementById('coachWeekList'), buildWeekActions(kind));
    const lead = document.getElementById('homeWeekLead');
    if (lead) lead.textContent = homeWeekLead(kind);
    const line = document.getElementById('homeCoachLine');
    if (line) {
      line.textContent = `سعرات اليوم ${formatArabicInt(state.dailyTargetCalories)} · هذي طاقة أكلك لليوم كامل، مو لكل وجبة`;
    }
  }

  function coachAnswer(id) {
    const cal = state.dailyTargetCalories;
    const perMeal = Math.max(1, Math.round(cal / 3));
    const bottles = Math.max(1, Math.round(state.targetWaterLiters / 0.5));
    const kind = inferCoachKind();
    if (id === 'calories') {
      return {
        title: 'وش معنى السعرات؟',
        body: calorieMeaningLead(),
        points: [
          'أي أكل له طاقة: رز، لحم، عصير، أو حلويات. السعرة هي مقياس هالطاقة.',
          `رقمك ${formatArabicInt(cal)} هو مجموع اليوم من أول وجبة لآخر شيء تاكله.`,
          'إذا ما تعرف الرقم الدقيق لوجبتك، سجّلها باسمها وتقدير قريب. مع الأيام بتصير أوضح.'
        ]
      };
    }
    if (id === 'split') {
      return {
        title: 'كم آكل وكيف أقسم يومي؟',
        body: `اليوم كامل حوالي ${formatArabicInt(cal)} سعرة. أسهل تقسيم: ٣ وجبات، كل وحدة تقريباً ${formatArabicInt(perMeal)} سعرة.`,
        points: [
          'فطور وغداء وعشاء أقرب من بعض، أحسن من وجبة ضخمة وباقي اليوم جوعان.',
          'إذا بقيت لك سعرات آخر الليل، تقدر تاخذ سناك صغير داخل الرقم، مو زيادة عليه.',
          'شاشة وجباتي توريك المتبقي. إذا وصل صفر، وقفت لهذا اليوم.'
        ]
      };
    }
    if (id === 'macros') {
      return {
        title: 'وش البروتين والكارب والدهون؟',
        body: `خطتك: بروتين ${formatArabicInt(state.protein)} جم، كارب ${formatArabicInt(state.carbs)} جم، دهون ${formatArabicInt(state.fats)} جم. الثلاثة مع بعض هي سعراتك، مو أشياء زيادة.`,
        points: [
          'البروتين يثبت عضلك. خل بكل وجبة قطعة لحم أو دجاج أو سمك أو بيض.',
          'الكارب طاقة يومك: رز، خبز، فواكه. ما تحتاج تمنعه.',
          'الدهون جزء صغير بكل وجبة. إلغاؤها ما يسرّع النتيجة ويصعّب الالتزام.'
        ]
      };
    }
    if (id === 'habits') {
      return {
        title: 'ليش الماء والخطوات والنوم؟',
        body: 'هالثلاثة ما تستبدل الأكل، لكنها تخليك تمشي على السعرات بدون ما يتعب جسمك أو يزيد جوعك.',
        points: [
          `الماء ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر، حوالي ${toArabicDigits(bottles)} عبوات نص لتر باليوم.`,
          `الخطوات ${formatArabicInt(state.targetSteps)}. فرّقها: مشي قصير بعد الوجبات أسهل من تجميعها آخر الليل.`,
          `النوم ${toArabicDigits(state.targetSleepHours)} ساعات. النوم الناقص يرفع الجوع اليوم اللي بعده.`
        ]
      };
    }
    if (id === 'weigh') {
      return {
        title: 'متى أسجل وزني؟',
        body: 'مرة بالأسبوع، الصباح بعد الحمام وقبل الأكل، وبنفس الملابس تقريباً. هذا يعطي المدرب مقارنة عادلة.',
        points: [
          'لا تسجل كل يوم. الميزان يتحرك من الماء والملح حتى لو أكلك مضبوط.',
          'ادخل تبويب تقدمي واكتب الوزن. المدرب يقارنه بالتسجيل اللي قبله.',
          'بعدها تطلع لك خطة الأسبوع الجاي: تكمل ولا تعدّل شيء واحد.'
        ]
      };
    }
    if (id === 'plateau') {
      return {
        title: 'إذا ثبت وزني وش أسوي؟',
        body: state.goal === 'maintain'
          ? 'إذا هدفك تثبيت الوزن، فالثبات نجاح. كمّل على نفس السعرات.'
          : 'ثبات الوزن أسبوع أمر طبيعي. ما نغيّر الخطة كل يوم، نختار تعديل واحد ونثبته ٧ أيام.',
        points: state.goal === 'gain'
          ? [
            'في البناء، الثبات يعني الأكل أقل من اللازم أو الحركة أعلى.',
            'اختر إما رفع ١٥٠ سعرة أو تخفيف الخطوات ١٬٠٠٠. واحد فقط.',
            'بعد ٧ أيام زن نفسك الصباح وارجع هنا.'
          ]
          : [
            'في النزول، الثبات ما يعني إن الخطة فشلت.',
            'اختر إما تنقيص ١٥٠ سعرة أو رفع الخطوات ١٬٥٠٠. واحد فقط.',
            'لا تسوي الاثنين مع بعض، عشان نعرف وش اللي حرّك الوزن.'
          ]
      };
    }
    return {
      title: 'وش خطة الأسبوع الجاي؟',
      body: homeWeekLead(kind),
      points: buildWeekActions(kind)
    };
  }

  function buildLocalCoachReply(questionText) {
    const remaining = Math.max(0, state.dailyTargetCalories - getDayCalories(selectedDateKey));
    return {
      title: 'رد المدرب على سؤالك',
      body: `بناءً على خطتك الحالية (${formatArabicInt(state.dailyTargetCalories)} سعرة يومياً، والمتبقي اليوم ${formatArabicInt(remaining)} سعرة)، ركّز على إتمام البروتين (${formatArabicInt(state.protein)} جم) والماء (${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر) قبل أي تغيير كبير.`,
      points: [
        `سؤالك: ${questionText}`,
        'الثبات على الخطة أسبوع كامل أوضح من الحكم على يوم واحد.',
        'يمكنك حفظ مفتاح Gemini API في الإعدادات بالأسفل لتفعيل الإجابات الذكية المفتوحة.'
      ]
    };
  }

  function formatReplyAsText(reply) {
    const extra = reply.points && reply.points.length
      ? `\n• ${reply.points.join('\n• ')}`
      : '';
    return `${reply.title}: ${reply.body}${extra}`;
  }

  function renderCoachChatThread() {
    const threadEl = document.getElementById('coachChatThread');
    if (!threadEl) return;
    threadEl.replaceChildren();

    coachChatHistory.forEach((msg) => {
      const bubble = document.createElement('div');
      bubble.className = `coach-bubble ${msg.role === 'user' ? 'user' : 'bot'}`;
      bubble.textContent = msg.text;
      threadEl.appendChild(bubble);
    });

    threadEl.scrollTop = threadEl.scrollHeight;
  }

  function pushCoachChatMessage(role, text) {
    coachChatHistory.push({ role, text });
    if (coachChatHistory.length > 24) {
      coachChatHistory = coachChatHistory.slice(-24);
    }
    renderCoachChatThread();
  }

  async function askCoachWithGemini(questionText) {
    const apiKey = getSavedGeminiKey();
    if (!apiKey) {
      return { reply: buildLocalCoachReply(questionText), usedAi: false };
    }

    const remaining = Math.max(0, state.dailyTargetCalories - getDayCalories(selectedDateKey));
    const recentHistory = coachChatHistory
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'المستخدم' : 'المدرب'}: ${m.text}`)
      .join('\n');

    const prompt = [
      'أنت مدرب لياقة وتغذية عربي مبسط للمبتدئين داخل تطبيق "وزنة". أجب بالعربية بوضوح واختصار عملي دون تعقيد.',
      `بيانات المستخدم: الهدف=${GOAL_NAMES[state.goal] || state.goal}، التدريب=${TRAINING_NAMES[state.training] || state.training}، الوزن الحالي=${state.currentWeight} كجم، الهدف=${state.targetWeight} كجم، السعرات اليومية=${state.dailyTargetCalories}، المتبقي اليوم=${remaining}، البروتين=${state.protein} جم، الكارب=${state.carbs} جم، الدهون=${state.fats} جم، الخطوات المطلوبة=${state.targetSteps}، الماء المطلوب=${state.targetWaterLiters} لتر.`,
      recentHistory ? `سياق المحادثة الأخير:\n${recentHistory}` : '',
      `سؤال المستخدم: ${questionText}`
    ].filter(Boolean).join('\n');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    if (!response.ok) {
      throw new Error('تعذر الاتصال بواجهة Gemini، تحقق من صحة المفتاح أو الشبكة.');
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('لم يرد نموذج Gemini بنص واضح.');
    }

    return {
      reply: {
        title: 'إجابة كوتش وزنة (Gemini)',
        body: text,
        points: []
      },
      usedAi: true
    };
  }

  function showCoachAnswerView(data) {
    const list = document.getElementById('coachQuestionList');
    const answer = document.getElementById('coachAnswer');
    list.classList.add('hidden');
    answer.classList.remove('hidden');
    document.getElementById('coachAnswerTitle').textContent = data.title;
    document.getElementById('coachAnswerBody').textContent = data.body;
    fillList(document.getElementById('coachAnswerPoints'), data.points || []);
  }

  function setCoachStatus(msg) {
    const statusEl = document.getElementById('coachStatusMsg');
    if (!statusEl) return;
    if (!msg) {
      statusEl.textContent = '';
      statusEl.classList.add('hidden');
      return;
    }
    statusEl.textContent = msg;
    statusEl.classList.remove('hidden');
  }

  function openCoachModal(questionId) {
    const modal = document.getElementById('coachModal');
    const list = document.getElementById('coachQuestionList');
    const answer = document.getElementById('coachAnswer');
    const keyInput = document.getElementById('geminiApiKeyInput');
    if (keyInput) {
      keyInput.value = getSavedGeminiKey();
    }
    setCoachStatus(
      getSavedGeminiKey()
        ? 'وضع Gemini API مفعّل على جهازك'
        : 'الردود المدمجة مفعّلة (مفتاح Gemini اختياري)'
    );

    if (coachChatHistory.length === 0) {
      pushCoachChatMessage(
        'bot',
        `حياك ${state.name ? `يا ${state.name}` : 'في وزنة'}. اسألني عن السعرات، وجباتك، أو خطة الأسبوع الجاي.`
      );
    } else {
      renderCoachChatThread();
    }

    list.classList.toggle('hidden', Boolean(questionId));
    answer.classList.toggle('hidden', !questionId);
    if (questionId) {
      const data = coachAnswer(questionId);
      showCoachAnswerView(data);
    }
    modal.classList.remove('hidden');
  }

  function closeCoachModal() {
    document.getElementById('coachModal').classList.add('hidden');
  }

  const step1El = document.getElementById('step-1');
  const step2El = document.getElementById('step-2');
  const step3El = document.getElementById('step-3');
  const mainAppEl = document.getElementById('main-app');

  function showScreen(screenName) {
    step1El.classList.toggle('hidden', screenName !== 'step-1');
    step2El.classList.toggle('hidden', screenName !== 'step-2');
    step3El.classList.toggle('hidden', screenName !== 'step-3');
    mainAppEl.classList.toggle('hidden', screenName !== 'main-app');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==================== المرحلة ١: المعلومات ====================
  const genderButtons = document.querySelectorAll('.gender-option');
  genderButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      genderButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.gender = btn.dataset.gender;
    });
  });

  document.getElementById('toStep2Btn').addEventListener('click', () => {
    const name = document.getElementById('userName').value.trim();
    const weight = parseFloat(document.getElementById('userWeight').value);
    const age = parseFloat(document.getElementById('userAge').value);
    const height = parseFloat(document.getElementById('userHeight').value);
    const activity = parseFloat(document.getElementById('userActivity').value);
    const alertEl = document.getElementById('step1Alert');

    if (!name || !weight || weight < 30 || !age || age < 12 || !height || height < 100) {
      alertEl.classList.remove('hidden');
      return;
    }

    alertEl.classList.add('hidden');
    state.name = name;
    state.startWeight = weight;
    state.planBaseWeight = weight;
    state.currentWeight = weight;
    state.age = age;
    state.height = height;
    state.activity = activity;
    state.calorieAdjustment = 0;
    state.stepsAdjustment = 0;

    updateStep2Calculations();
    showScreen('step-2');
  });

  // ==================== المرحلة ٢: الاحتياج ورسم الخطة ====================
  function updateStep2Calculations() {
    document.getElementById('step2Greeting').textContent =
      `حياك يا ${state.name}، اختر هدفك وأسلوب تدريبك لنرسم خطتك اليومية`;

    const { maintain, loss, gain } = recalculatePlanTargets();

    document.getElementById('maintainCaloriesBadge').textContent = `${formatArabicInt(maintain)} سعرة`;
    document.getElementById('previewLossCal').textContent = `${formatArabicInt(loss)} سعرة`;
    document.getElementById('previewMaintainCal').textContent = `${formatArabicInt(maintain)} سعرة`;
    document.getElementById('previewGainCal').textContent = `${formatArabicInt(gain)} سعرة`;

    document.getElementById('drawnPlanTitle').textContent =
      `${GOAL_NAMES[state.goal]} · ${TRAINING_NAMES[state.training]}`;
    document.getElementById('drawnPlanCalories').textContent = formatArabicInt(state.dailyTargetCalories);
    document.getElementById('drawnProtein').textContent = `${formatArabicInt(state.protein)} جم`;
    document.getElementById('drawnCarbs').textContent = `${formatArabicInt(state.carbs)} جم`;
    document.getElementById('drawnFats').textContent = `${formatArabicInt(state.fats)} جم`;

    document.getElementById('reqWaterStep2').textContent = `${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر`;
    document.getElementById('reqStepsStep2').textContent = formatArabicInt(state.targetSteps);
    document.getElementById('reqSleepStep2').textContent = `${toArabicDigits(state.targetSleepHours)} ساعات`;
    renderStep2Coach();
  }

  document.querySelectorAll('.choice-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.choice-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      state.goal = card.dataset.goal;
      updateStep2Calculations();
    });
  });

  document.querySelectorAll('.pill-choice').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill-choice').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      state.training = pill.dataset.training;
      updateStep2Calculations();
    });
  });

  document.getElementById('backToStep1Btn').addEventListener('click', () => showScreen('step-1'));

  document.getElementById('toStep3Btn').addEventListener('click', () => {
    document.getElementById('step3CurrentWeight').textContent =
      `${toArabicDigits(state.currentWeight.toFixed(1))} كجم`;

    const targetInput = document.getElementById('targetWeightInput');
    if (state.goal === 'loss') {
      targetInput.value = Math.max(40, Number((state.currentWeight - 5).toFixed(1)));
    } else if (state.goal === 'gain') {
      targetInput.value = Number((state.currentWeight + 5).toFixed(1));
    } else {
      targetInput.value = state.currentWeight.toFixed(1);
    }

    updateStep3Preview();
    showScreen('step-3');
  });

  // ==================== المرحلة ٣: تقدم المستخدم ====================
  function updateStep3Preview() {
    const targetVal = parseFloat(document.getElementById('targetWeightInput').value);
    const pace = parseFloat(document.getElementById('paceSelect').value) || 0.5;

    if (!targetVal || targetVal < 30) return;

    const diff = Math.abs(state.currentWeight - targetVal);
    const weeks = Math.max(1, Math.ceil(diff / pace));

    document.getElementById('step3DiffNum').textContent = toArabicDigits(diff.toFixed(1));
    document.getElementById('estimatedWeeksLabel').textContent = `المدة المتوقعة: ${toArabicDigits(weeks)} أسابيع`;
    document.getElementById('step3FooterNote').textContent =
      diff < 0.1 ? 'هدفك هو المحافظة على وزنك الحالي' : `باقي ${toArabicDigits(diff.toFixed(1))} كجم على هدفك`;
    renderStep3Coach();
  }

  document.getElementById('targetWeightInput').addEventListener('input', updateStep3Preview);
  document.getElementById('paceSelect').addEventListener('change', updateStep3Preview);
  document.getElementById('backToStep2Btn').addEventListener('click', () => showScreen('step-2'));

  document.getElementById('finishSetupBtn').addEventListener('click', () => {
    const targetVal = parseFloat(document.getElementById('targetWeightInput').value);
    const alertEl = document.getElementById('step3Alert');

    if (!targetVal || targetVal < 30 || targetVal > 250) {
      alertEl.classList.remove('hidden');
      return;
    }

    alertEl.classList.add('hidden');
    state.targetWeight = targetVal;
    state.setupComplete = true;
    state.guideDismissed = false;
    selectedDateKey = todayKey;
    shouldScrollDatesToEnd = true;

    state.dailyLogs = {
      [todayKey]: { waterLiters: 0, steps: 0, sleepHours: 0, meals: [] }
    };
    state.weightHistory = [
      { label: 'وزن البداية', weight: state.currentWeight, note: 'بداية الخطة' }
    ];
    coachHoldAdjustment = false;
    document.getElementById('progressFeedbackCard').classList.add('hidden');
    document.getElementById('plateauActions').classList.add('hidden');

    saveState();
    renderMainDashboard();
    showScreen('main-app');
  });

  // ==================== مربعات التواريخ والمجموع الأسبوعي ====================
  function renderDateBoxes() {
    const stripEl = document.getElementById('datesStrip');
    const daysToShow = 15;
    stripEl.replaceChildren();

    for (let offset = daysToShow - 1; offset >= 0; offset--) {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - offset);
      const key = getLocalDateKey(d);
      const dayNumArabic = toArabicDigits(d.getDate());
      const weekdayName = ARABIC_DAYS[d.getDay()];
      const eatenCal = getDayCalories(key);
      const calText = eatenCal > 0 ? formatArabicInt(eatenCal) : '٠';
      const isSelected = key === selectedDateKey;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `date-box ${isSelected ? 'active' : ''}`;
      btn.dataset.date = key;

      const calRow = document.createElement('span');
      calRow.className = `date-cal-row ${eatenCal > 0 ? 'has-cal' : ''}`;
      calRow.dir = 'ltr';

      const calNum = document.createElement('span');
      calNum.className = 'date-cal-num';
      calNum.textContent = calText;

      const calUnit = document.createElement('span');
      calUnit.className = 'date-cal-unit';
      calUnit.textContent = 'cal';

      calRow.append(calNum, calUnit);

      const dateNumEl = document.createElement('strong');
      dateNumEl.className = 'date-num';
      dateNumEl.textContent = dayNumArabic;

      const weekdayEl = document.createElement('span');
      weekdayEl.className = 'date-weekday';
      weekdayEl.textContent = weekdayName;

      btn.append(calRow, dateNumEl, weekdayEl);
      btn.addEventListener('click', () => {
        selectedDateKey = key;
        shouldScrollDatesToEnd = false;
        renderMainDashboard();
      });

      stripEl.appendChild(btn);
    }

    const weeklyTarget = state.dailyTargetCalories * 7;
    const weeklyConsumed = getWeeklyCalories(selectedDateKey);

    document.getElementById('weeklyTargetLabel').textContent =
      `سعرات الأسبوع: ${formatArabicInt(weeklyTarget)} سعرة`;

    const weeklyPillEl = document.getElementById('weeklyConsumedPill');
    weeklyPillEl.textContent = `أكلت أسبوعياً: ${formatArabicInt(weeklyConsumed)} سعرة`;
    weeklyPillEl.classList.toggle('over-limit', weeklyConsumed > weeklyTarget);

    if (shouldScrollDatesToEnd) {
      const activeBox = stripEl.querySelector('.date-box.active');
      if (activeBox) {
        activeBox.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
      }
      shouldScrollDatesToEnd = false;
    }
  }

  function renderLoggedMealsList(meals) {
    const listEl = document.getElementById('loggedMealsList');
    listEl.replaceChildren();

    if (!meals || meals.length === 0) {
      const emptyRow = document.createElement('div');
      emptyRow.className = 'logged-item';

      const emptyLabel = document.createElement('span');
      emptyLabel.textContent = 'لا توجد وجبات مسجلة في هذا اليوم';

      const emptyCal = document.createElement('span');
      emptyCal.textContent = '٠ سعرة';

      emptyRow.append(emptyLabel, emptyCal);
      listEl.appendChild(emptyRow);
      return;
    }

    meals.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'logged-item';

      const mealName = document.createElement('span');
      mealName.textContent = m.name;

      const mealCal = document.createElement('strong');
      mealCal.textContent = `${formatArabicInt(m.calories)} سعرة`;

      row.append(mealName, mealCal);
      listEl.appendChild(row);
    });
  }

  function renderWeightHistoryList(historyItems) {
    const historyEl = document.getElementById('weightHistoryList');
    historyEl.replaceChildren();

    historyItems
      .slice()
      .reverse()
      .forEach((item) => {
        const row = document.createElement('div');
        row.className = 'logged-item';

        const leftWrap = document.createElement('div');
        const weightEl = document.createElement('strong');
        weightEl.textContent = `${toArabicDigits(Number(item.weight).toFixed(1))} كجم`;

        const labelEl = document.createElement('span');
        labelEl.style.display = 'block';
        labelEl.style.fontSize = '12px';
        labelEl.style.color = 'var(--muted)';
        labelEl.textContent = item.label;

        leftWrap.append(weightEl, labelEl);

        const tagEl = document.createElement('span');
        tagEl.className = 'history-tag';
        tagEl.textContent = item.note;

        row.append(leftWrap, tagEl);
        historyEl.appendChild(row);
      });
  }

  // ==================== المرحلة ٤: الشاشة الرئيسية والتقدم الذكي ====================
  function renderMainDashboard() {
    const hour = new Date().getHours();
    document.getElementById('greetingText').textContent = hour < 12 ? 'صباح الخير' : 'مساء الخير';
    document.getElementById('homeStatusText').textContent = `يومك ماشي حلو يا ${state.name}`;

    document.getElementById('heroWeightNum').textContent = toArabicDigits(state.currentWeight.toFixed(1));

    const diff = Math.abs(state.currentWeight - state.targetWeight);
    if (diff < 0.1) {
      document.getElementById('heroRemainingText').textContent = 'وصلت لوزنك المستهدف، أحسنت';
      document.getElementById('weightProgressFill').style.width = '100%';
    } else {
      document.getElementById('heroRemainingText').textContent =
        `باقي ${toArabicDigits(diff.toFixed(1))} كجم على هدفك`;

      const totalDistance = Math.abs(state.startWeight - state.targetWeight) || diff;
      const achieved = Math.max(0, totalDistance - diff);
      const percent = Math.min(95, Math.max(25, Math.round((achieved / totalDistance) * 100)));
      document.getElementById('weightProgressFill').style.width = `${percent}%`;
    }

    renderDateBoxes();

    const bannerEl = document.getElementById('welcomeGuideBanner');
    const reopenBtn = document.getElementById('reopenGuideBtn');
    document.getElementById('guideTargetsSummary').textContent =
      `${formatArabicInt(state.dailyTargetCalories)} سعرة باليوم · ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر ماء · ${formatArabicInt(state.targetSteps)} خطوة · ${toArabicDigits(state.targetSleepHours)} ساعات نوم`;
    document.getElementById('guideDesc').textContent =
      'السعرات هي طاقة أكلك لليوم كامل، مو لكل وجبة. سجّل وجباتك عشان تشوف المتبقي، واضغط بطاقات الماء والخطوات والنوم وسجّل رقمك. بعد ٧ أيام حدّث وزنك في تقدمي عشان المدرب يعطيك خطة الأسبوع اللي بعده.';

    bannerEl.classList.toggle('hidden', state.guideDismissed);
    reopenBtn.classList.toggle('hidden', !state.guideDismissed);

    const activeDayLog = getDayLog(selectedDateKey);

    document.getElementById('waterValue').textContent =
      `${toArabicDigits(Number(activeDayLog.waterLiters).toFixed(1))} لتر`;
    document.getElementById('waterTargetSub').textContent =
      `من ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر`;

    document.getElementById('stepsValue').textContent = formatArabicInt(activeDayLog.steps);
    document.getElementById('stepsTargetSub').textContent = `من ${formatArabicInt(state.targetSteps)}`;

    document.getElementById('sleepValue').textContent = `${toArabicDigits(activeDayLog.sleepHours)} س`;
    document.getElementById('sleepTargetSub').textContent = `من ${toArabicDigits(state.targetSleepHours)} س`;

    const selectedDayLabelShort = formatFullArabicDate(selectedDateKey, todayKey);
    document.getElementById('mealsHeaderTitle').textContent =
      selectedDateKey === todayKey ? 'وجباتي اليوم' : 'وجبات اليوم المختار';
    document.getElementById('mealsHeaderSubtitle').textContent = selectedDayLabelShort;
    document.getElementById('mealsLogHeading').textContent = `سجل وجبات (${selectedDayLabelShort})`;

    const consumed = getDayCalories(selectedDateKey);
    const remainingCal = Math.max(0, state.dailyTargetCalories - consumed);

    document.getElementById('totalTargetBadge').textContent = `${formatArabicInt(state.dailyTargetCalories)} سعرة`;
    document.getElementById('remainingCaloriesNum').textContent = formatArabicInt(remainingCal);
    document.getElementById('macroProtein').textContent = `${formatArabicInt(state.protein)} جم`;
    document.getElementById('macroCarbs').textContent = `${formatArabicInt(state.carbs)} جم`;
    document.getElementById('macroFats').textContent = `${formatArabicInt(state.fats)} جم`;
    renderMealsCoach();
    document.getElementById('quickMealHint').textContent =
      `حوالي ${formatArabicInt(580)} سعرة. إذا ضفتها تنقص من رصيد اليوم، مو وجبة زيادة فوق الخطة.`;

    renderLoggedMealsList(activeDayLog.meals);

    document.getElementById('progressSummaryPlan').textContent =
      `${GOAL_NAMES[state.goal]} · ${TRAINING_NAMES[state.training]}`;
    document.getElementById('progressSummaryTarget').textContent =
      `الهدف: ${toArabicDigits(state.targetWeight.toFixed(1))} كجم · السعرات: ${formatArabicInt(state.dailyTargetCalories)} سعرة`;

    document.getElementById('progressCurrentBadge').textContent =
      `الحالي: ${toArabicDigits(state.currentWeight.toFixed(1))} كجم`;

    document.getElementById('reqWaterProgress').textContent = `${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر`;
    document.getElementById('reqStepsProgress').textContent = formatArabicInt(state.targetSteps);
    document.getElementById('reqSleepProgress').textContent = `${toArabicDigits(state.targetSleepHours)} ساعات`;

    const historyItems = state.weightHistory && state.weightHistory.length > 0
      ? state.weightHistory
      : [{ label: 'الوزن المسجل', weight: state.currentWeight, note: 'الحالي' }];

    renderWeightHistoryList(historyItems);
    applyCoachWeek(inferCoachKind());
  }

  document.getElementById('dismissGuideBtn').addEventListener('click', () => {
    state.guideDismissed = true;
    saveState();
    renderMainDashboard();
  });

  document.getElementById('reopenGuideBtn').addEventListener('click', () => {
    state.guideDismissed = false;
    saveState();
    renderMainDashboard();
  });

  // ==================== نافذة التسجيل اليدوي (Modal) ====================
  let activeMetric = null;
  const modalBackdrop = document.getElementById('dailyLogModal');
  const modalInput = document.getElementById('logModalInput');
  const modalError = document.getElementById('logModalError');

  function openLogModal(metric) {
    activeMetric = metric;
    modalError.classList.add('hidden');
    const activeDayLog = getDayLog(selectedDateKey);
    const dateTitle = formatFullArabicDate(selectedDateKey, todayKey);

    if (metric === 'water') {
      document.getElementById('logModalTitle').textContent = 'تسجيل شرب الماء';
      document.getElementById('logModalTargetBadge').textContent =
        `المطلوب: ${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر`;
      document.getElementById('logModalSubtitle').textContent = `أدخل إجمالي الماء لـ (${dateTitle}) باللتر`;
      document.getElementById('logModalLabel').textContent = 'الكمية اليومية (لتر)';
      modalInput.step = '0.1';
      modalInput.placeholder = '2.5';
      modalInput.value = activeDayLog.waterLiters > 0 ? activeDayLog.waterLiters : '';
    } else if (metric === 'steps') {
      document.getElementById('logModalTitle').textContent = 'تسجيل الخطوات';
      document.getElementById('logModalTargetBadge').textContent =
        `المطلوب: ${formatArabicInt(state.targetSteps)} خطوة`;
      document.getElementById('logModalSubtitle').textContent = `أدخل عدد خطواتك لـ (${dateTitle})`;
      document.getElementById('logModalLabel').textContent = 'عدد الخطوات';
      modalInput.step = '1';
      modalInput.placeholder = '6500';
      modalInput.value = activeDayLog.steps > 0 ? activeDayLog.steps : '';
    } else if (metric === 'sleep') {
      document.getElementById('logModalTitle').textContent = 'تسجيل ساعات النوم';
      document.getElementById('logModalTargetBadge').textContent =
        `المطلوب: ${toArabicDigits(state.targetSleepHours)} ساعات`;
      document.getElementById('logModalSubtitle').textContent = `أدخل ساعات النوم المسجلة لـ (${dateTitle})`;
      document.getElementById('logModalLabel').textContent = 'عدد الساعات';
      modalInput.step = '0.5';
      modalInput.placeholder = '7.5';
      modalInput.value = activeDayLog.sleepHours > 0 ? activeDayLog.sleepHours : '';
    }

    modalBackdrop.classList.remove('hidden');
    modalInput.focus();
  }

  document.getElementById('waterCard').addEventListener('click', () => openLogModal('water'));
  document.getElementById('stepsCard').addEventListener('click', () => openLogModal('steps'));
  document.getElementById('sleepCard').addEventListener('click', () => openLogModal('sleep'));

  document.getElementById('closeLogModalBtn').addEventListener('click', () => {
    modalBackdrop.classList.add('hidden');
  });

  document.getElementById('saveLogModalBtn').addEventListener('click', () => {
    const val = parseFloat(modalInput.value);
    if (isNaN(val) || val < 0) {
      modalError.classList.remove('hidden');
      return;
    }

    const activeDayLog = getDayLog(selectedDateKey);

    if (activeMetric === 'water') {
      if (val > 20) {
        modalError.classList.remove('hidden');
        return;
      }
      activeDayLog.waterLiters = Number(val.toFixed(1));
    } else if (activeMetric === 'steps') {
      if (val > 100000) {
        modalError.classList.remove('hidden');
        return;
      }
      activeDayLog.steps = Math.round(val);
    } else if (activeMetric === 'sleep') {
      if (val > 24) {
        modalError.classList.remove('hidden');
        return;
      }
      activeDayLog.sleepHours = Number(val.toFixed(1));
    }

    modalBackdrop.classList.add('hidden');
    saveState();
    renderMainDashboard();
  });

  const navButtons = document.querySelectorAll('.nav-item');
  const tabViews = document.querySelectorAll('.tab-view');

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      navButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      tabViews.forEach((v) => v.classList.toggle('hidden', v.id !== target));
      if (target === 'view-home') {
        renderMainDashboard();
      }
    });
  });

  const quickAddBtn = document.getElementById('quickAddMealBtn');
  quickAddBtn.addEventListener('click', () => {
    const activeDayLog = getDayLog(selectedDateKey);
    activeDayLog.meals.push({ name: 'كبسة دجاج مع سلطة', calories: 580 });
    quickAddBtn.textContent = 'تم';
    setTimeout(() => {
      quickAddBtn.textContent = 'أضف';
    }, 1000);
    saveState();
    renderMainDashboard();
  });

  document.getElementById('addCustomMealBtn').addEventListener('click', () => {
    const nameEl = document.getElementById('mealNameInput');
    const calEl = document.getElementById('mealCalInput');
    const name = nameEl.value.trim();
    const calories = parseInt(calEl.value, 10);
    if (!name || !calories || calories <= 0) return;

    const activeDayLog = getDayLog(selectedDateKey);
    activeDayLog.meals.push({ name, calories });
    nameEl.value = '';
    calEl.value = '';
    saveState();
    renderMainDashboard();
  });

  document.getElementById('clearMealsBtn').addEventListener('click', () => {
    const activeDayLog = getDayLog(selectedDateKey);
    activeDayLog.meals = [];
    saveState();
    renderMainDashboard();
  });

  // ==================== التقييم الذكي وتحديث الخطة في تبويب تقدمي ====================
  const feedbackCard = document.getElementById('progressFeedbackCard');
  const feedbackBadge = document.getElementById('feedbackBadge');
  const feedbackTitle = document.getElementById('feedbackTitle');
  const feedbackMessage = document.getElementById('feedbackMessage');
  const plateauActions = document.getElementById('plateauActions');
  const cutCaloriesTipBtn = document.getElementById('cutCaloriesTipBtn');
  const boostStepsTipBtn = document.getElementById('boostStepsTipBtn');

  document.getElementById('saveNewWeightBtn').addEventListener('click', () => {
    const newW = parseFloat(document.getElementById('updateWeightInput').value);
    const alertEl = document.getElementById('weightUpdateAlert');

    if (!newW || newW < 30 || newW > 250) {
      alertEl.classList.remove('hidden');
      return;
    }

    alertEl.classList.add('hidden');

    const oldW = state.currentWeight;
    const change = Number((newW - oldW).toFixed(1));
    coachHoldAdjustment = false;

    state.currentWeight = newW;

    const remainingToGoal = Math.abs(state.currentWeight - state.targetWeight);
    let historyNote = 'ثبات';
    if (change < -0.05) historyNote = `-${toArabicDigits(Math.abs(change).toFixed(1))} كجم`;
    if (change > 0.05) historyNote = `+${toArabicDigits(change.toFixed(1))} كجم`;

    if (!state.weightHistory) state.weightHistory = [];
    state.weightHistory.push({
      label: `تحديث رقم ${toArabicDigits(state.weightHistory.length)}`,
      weight: newW,
      note: historyNote
    });

    feedbackCard.classList.remove('hidden', 'positive');
    plateauActions.classList.add('hidden');

    if (Math.abs(change) <= 0.1) {
      feedbackBadge.textContent = 'تنبيه ثبات الوزن';
      feedbackTitle.textContent = `وزنك ثبت عند ${toArabicDigits(newW.toFixed(1))} كجم`;

      if (state.goal === 'maintain') {
        feedbackCard.classList.add('positive');
        feedbackBadge.textContent = 'هذا هو الهدف';
        feedbackTitle.textContent = `وزنك ثابت عند ${toArabicDigits(newW.toFixed(1))} كجم`;
        feedbackMessage.textContent =
          `الثبات هنا نجاح. كمّل على نفس السعرات (${formatArabicInt(state.dailyTargetCalories)} سعرة) والأسبوع الجاي زن بنفس الطريقة.`;
      } else if (state.goal === 'gain') {
        feedbackMessage.textContent =
          'وزنك ثبت في مرحلة البناء. اختر تعديل واحد فقط وثبّته ٧ أيام:';
        cutCaloriesTipBtn.textContent = 'ارفع ١٥٠ سعرة';
        boostStepsTipBtn.textContent = 'قلّل الخطوات ١,٠٠٠';
        plateauActions.classList.remove('hidden');
      } else {
        feedbackMessage.textContent =
          'ثبات الوزن أمر طبيعي. اختر تعديل واحد فقط وثبّته ٧ أيام، ولا تغيّر الاثنين مع بعض:';
        cutCaloriesTipBtn.textContent = 'قلّل ١٥٠ سعرة';
        boostStepsTipBtn.textContent = 'ارفع الخطوات ١,٥٠٠';
        plateauActions.classList.remove('hidden');
      }
    } else if (change < -0.1) {
      const lost = toArabicDigits(Math.abs(change).toFixed(1));
      feedbackCard.classList.add('positive');
      feedbackBadge.textContent = 'تطور ممتاز';
      feedbackTitle.textContent = `ممتاز! نزلت ${lost} كجم`;

      if (remainingToGoal < 0.1) {
        feedbackMessage.textContent =
          `وصلت لوزنك المستهدف ${toArabicDigits(newW.toFixed(1))} كجم! سعراتك الحالية (${formatArabicInt(state.dailyTargetCalories)} سعرة) ممتازة، استمر عليها.`;
      } else {
        feedbackMessage.textContent =
          `وزنك الآن ${toArabicDigits(newW.toFixed(1))} كجم وباقي ${toArabicDigits(remainingToGoal.toFixed(1))} كجم على هدفك. خطتك الحالية شغالة صح، استمر على نفس السعرات (${formatArabicInt(state.dailyTargetCalories)} سعرة).`;
      }
    } else {
      const gained = toArabicDigits(change.toFixed(1));
      if (state.goal === 'gain') {
        feedbackCard.classList.add('positive');
        feedbackBadge.textContent = 'تقدم في البناء';
        feedbackTitle.textContent = `أحسنت! زدت ${gained} كجم`;
        feedbackMessage.textContent =
          `وزنك الآن ${toArabicDigits(newW.toFixed(1))} كجم. خطتك الحالية تعطيك نتائج ممتازة، استمر على نفس السعرات (${formatArabicInt(state.dailyTargetCalories)} سعرة).`;
      } else {
        feedbackBadge.textContent = 'ملاحظة متابعة';
        feedbackTitle.textContent = `زيادة بمقدار ${gained} كجم`;
        feedbackMessage.textContent =
          `لا تشيل هم، التذبذب اليومي بسبب السوائل طبيعي. استمر على نفس سعراتك (${formatArabicInt(state.dailyTargetCalories)} سعرة) والتزم بشرب الماء والخطوات.`;
      }
    }

    document.getElementById('updateWeightInput').value = '';
    saveState();
    renderMainDashboard();
    feedbackCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  cutCaloriesTipBtn.addEventListener('click', () => {
    coachHoldAdjustment = true;
    const delta = state.goal === 'gain' ? 150 : -150;
    state.calorieAdjustment = (state.calorieAdjustment || 0) + delta;
    recalculatePlanTargets();
    plateauActions.classList.add('hidden');
    feedbackCard.classList.add('positive');
    feedbackBadge.textContent = 'تم تعديل الخطة';
    feedbackTitle.textContent = state.goal === 'gain'
      ? 'تمت زيادة ١٥٠ سعرة لخطتك'
      : 'تم تقليل ١٥٠ سعرة من خطتك';
    feedbackMessage.textContent =
      `سعراتك اليومية الجديدة هي ${formatArabicInt(state.dailyTargetCalories)} سعرة وتحدّثت في شاشة وجباتي.`;
    saveState();
    renderMainDashboard();
  });

  boostStepsTipBtn.addEventListener('click', () => {
    coachHoldAdjustment = true;
    const stepDelta = state.goal === 'gain' ? -1000 : 1500;
    state.stepsAdjustment = (state.stepsAdjustment || 0) + stepDelta;
    recalculatePlanTargets();
    plateauActions.classList.add('hidden');
    feedbackCard.classList.add('positive');
    feedbackBadge.textContent = 'تم تعديل الخطة';
    feedbackTitle.textContent = state.goal === 'gain'
      ? 'تم تقليل هدف الخطوات ١,٠٠٠ خطوة'
      : 'تم رفع هدف الخطوات ١,٥٠٠ خطوة';
    feedbackMessage.textContent =
      `هدفك اليومي الجديد هو ${formatArabicInt(state.targetSteps)} خطوة وتحدّث في الشاشة الرئيسية.`;
    saveState();
    renderMainDashboard();
  });

  document.getElementById('restartOnboardingBtn').addEventListener('click', () => {
    state.setupComplete = false;
    saveState();
    showScreen('step-1');
  });

  const coachQuestionList = document.getElementById('coachQuestionList');
  COACH_QUESTIONS.forEach((question) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'coach-q-btn';
    btn.textContent = question.label;
    btn.addEventListener('click', () => {
      const data = coachAnswer(question.id);
      pushCoachChatMessage('user', question.label);
      pushCoachChatMessage('bot', formatReplyAsText(data));
      openCoachModal(question.id);
    });
    coachQuestionList.appendChild(btn);
  });

  const floatingCoachFab = document.getElementById('floatingCoachFab');
  if (floatingCoachFab) {
    floatingCoachFab.addEventListener('click', () => openCoachModal());
  }

  [
    'step2AskCoachBtn',
    'openCoachHomeBtn',
    'openCoachFromGuide',
    'openCoachMealsBtn',
    'openCoachProgressBtn'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('click', () => openCoachModal());
    }
  });

  const coachChatForm = document.getElementById('coachChatForm');
  const coachCustomInput = document.getElementById('coachCustomInput');
  const askCustomCoachBtn = document.getElementById('askCustomCoachBtn');

  if (coachChatForm && coachCustomInput && askCustomCoachBtn) {
    coachChatForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const q = coachCustomInput.value.trim();
      if (!q) {
        setCoachStatus('اكتب سؤالك أولاً قبل الإرسال.');
        return;
      }

      coachCustomInput.value = '';
      pushCoachChatMessage('user', q);
      askCustomCoachBtn.disabled = true;
      setCoachStatus(getSavedGeminiKey() ? 'جاري إرسال سؤالك إلى Gemini...' : 'جاري تجهيز رد المدرب...');

      try {
        const result = await askCoachWithGemini(q);
        showCoachAnswerView(result.reply);
        pushCoachChatMessage('bot', formatReplyAsText(result.reply));
        setCoachStatus(
          result.usedAi
            ? 'تم توليد الرد عبر Gemini بناءً على بيانات خطتك.'
            : 'تم عرض رد محلي (أضف مفتاح Gemini للردود المفتوحة).'
        );
      } catch (err) {
        const fallback = buildLocalCoachReply(q);
        showCoachAnswerView(fallback);
        pushCoachChatMessage('bot', formatReplyAsText(fallback));
        setCoachStatus(err?.message || 'تعذر الاتصال بـ Gemini؛ تم عرض الرد المحلي.');
      } finally {
        askCustomCoachBtn.disabled = false;
        coachCustomInput.focus();
      }
    });
  }

  const saveGeminiKeyBtn = document.getElementById('saveGeminiKeyBtn');
  const clearGeminiKeyBtn = document.getElementById('clearGeminiKeyBtn');
  const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');

  if (saveGeminiKeyBtn && geminiApiKeyInput) {
    saveGeminiKeyBtn.addEventListener('click', () => {
      const val = geminiApiKeyInput.value.trim();
      setSavedGeminiKey(val);
      setCoachStatus(
        val
          ? 'تم حفظ مفتاح Gemini API محلياً على متصفحك.'
          : 'لم يتم إدخال مفتاح؛ سيعمل المدرب بالردود المدمجة.'
      );
    });
  }

  if (clearGeminiKeyBtn && geminiApiKeyInput) {
    clearGeminiKeyBtn.addEventListener('click', () => {
      geminiApiKeyInput.value = '';
      setSavedGeminiKey('');
      setCoachStatus('تم حذف مفتاح Gemini API من المتصفح.');
    });
  }

  document.getElementById('closeCoachModalBtn').addEventListener('click', closeCoachModal);
  document.getElementById('coachBackBtn').addEventListener('click', () => openCoachModal());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCoachModal();
  });

  if (state.setupComplete) {
    renderMainDashboard();
    showScreen('main-app');
  } else {
    showScreen('step-1');
  }
});