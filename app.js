document.addEventListener('DOMContentLoaded', () => {
    const entrySplashModal = document.getElementById('entrySplashModal');
  const closeSplashBtn = document.getElementById('closeSplashBtn');
  if (closeSplashBtn && entrySplashModal) {
    closeSplashBtn.addEventListener('click', () => {
      entrySplashModal.classList.add('hidden');
    });
  }
  const STORAGE_KEY = 'wazna_calendar_v5';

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

  // حساب مجموع السعرات المستهلكة خلال الأسبوع (من الأحد إلى السبت)
  function getWeeklyCalories(dateKey) {
    const d = parseDateKey(dateKey);
    const dayOfWeek = d.getDay(); // 0 = الأحد .. 6 = السبت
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

    saveState();
    renderMainDashboard();
    showScreen('main-app');
  });

  // ==================== مربعات التواريخ والمجموع الأسبوعي ====================
  function renderDateBoxes() {
    const stripEl = document.getElementById('datesStrip');
    const daysToShow = 15;
    let html = '';

    for (let offset = daysToShow - 1; offset >= 0; offset--) {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - offset);
      const key = getLocalDateKey(d);
      const dayNumArabic = toArabicDigits(d.getDate());
      const weekdayName = ARABIC_DAYS[d.getDay()];
      const eatenCal = getDayCalories(key);
      const calText = eatenCal > 0 ? formatArabicInt(eatenCal) : '٠';
      const isSelected = key === selectedDateKey;

      html += `
        <button type="button" class="date-box ${isSelected ? 'active' : ''}" data-date="${key}">
          <span class="date-cal-row ${eatenCal > 0 ? 'has-cal' : ''}" dir="ltr">
            <span class="date-cal-num">${calText}</span>
            <span class="date-cal-unit">cal</span>
          </span>
          <strong class="date-num">${dayNumArabic}</strong>
          <span class="date-weekday">${weekdayName}</span>
        </button>
      `;
    }

    stripEl.innerHTML = html;

    // تحديث المجموع الأسبوعي والاستهلاك الأسبوعي أعلى المربعات
    const weeklyTarget = state.dailyTargetCalories * 7;
    const weeklyConsumed = getWeeklyCalories(selectedDateKey);

    document.getElementById('weeklyTargetLabel').textContent =
      `سعرات الأسبوع: ${formatArabicInt(weeklyTarget)} سعرة`;

    const weeklyPillEl = document.getElementById('weeklyConsumedPill');
    weeklyPillEl.textContent = `أكلت أسبوعياً: ${formatArabicInt(weeklyConsumed)} سعرة`;
    weeklyPillEl.classList.toggle('over-limit', weeklyConsumed > weeklyTarget);

    stripEl.querySelectorAll('.date-box').forEach((box) => {
      box.addEventListener('click', () => {
        selectedDateKey = box.dataset.date;
        shouldScrollDatesToEnd = false;
        renderMainDashboard();
      });
    });

    if (shouldScrollDatesToEnd) {
      const activeBox = stripEl.querySelector('.date-box.active');
      if (activeBox) {
        activeBox.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
      }
      shouldScrollDatesToEnd = false;
    }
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
      `${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر ماء · ${formatArabicInt(state.targetSteps)} خطوة · ${toArabicDigits(state.targetSleepHours)} ساعات نوم`;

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

    const listEl = document.getElementById('loggedMealsList');
    if (activeDayLog.meals.length === 0) {
      listEl.innerHTML = '<div class="logged-item"><span>لا توجد وجبات مسجلة في هذا اليوم</span><span>٠ سعرة</span></div>';
    } else {
      listEl.innerHTML = activeDayLog.meals
        .map((m) => `<div class="logged-item"><span>${m.name}</span><strong>${formatArabicInt(m.calories)} سعرة</strong></div>`)
        .join('');
    }

    document.getElementById('progressSummaryPlan').textContent =
      `${GOAL_NAMES[state.goal]} · ${TRAINING_NAMES[state.training]}`;
    document.getElementById('progressSummaryTarget').textContent =
      `الهدف: ${toArabicDigits(state.targetWeight.toFixed(1))} كجم · السعرات: ${formatArabicInt(state.dailyTargetCalories)} سعرة`;

    document.getElementById('progressCurrentBadge').textContent =
      `الحالي: ${toArabicDigits(state.currentWeight.toFixed(1))} كجم`;

    document.getElementById('reqWaterProgress').textContent = `${toArabicDigits(state.targetWaterLiters.toFixed(1))} لتر`;
    document.getElementById('reqStepsProgress').textContent = formatArabicInt(state.targetSteps);
    document.getElementById('reqSleepProgress').textContent = `${toArabicDigits(state.targetSleepHours)} ساعات`;

    const historyEl = document.getElementById('weightHistoryList');
    const historyItems = state.weightHistory && state.weightHistory.length > 0
      ? state.weightHistory
      : [{ label: 'الوزن المسجل', weight: state.currentWeight, note: 'الحالي' }];

    historyEl.innerHTML = historyItems
      .slice()
      .reverse()
      .map((item) => `
        <div class="logged-item">
          <div>
            <strong>${toArabicDigits(Number(item.weight).toFixed(1))} كجم</strong>
            <span style="display:block; font-size:12px; color:var(--muted);">${item.label}</span>
          </div>
          <span class="history-tag">${item.note}</span>
        </div>
      `)
      .join('');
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

      if (state.goal === 'gain') {
        feedbackMessage.textContent =
          'وزنك ثبت في مرحلة البناء. لزيادة الكتلة العضلية وتحريك الميزان، اختر أحد التعديلين:';
        cutCaloriesTipBtn.textContent = 'ارفع ١٥٠ سعرة';
        boostStepsTipBtn.textContent = 'قلّل الخطوات ١,٠٠٠';
      } else {
        feedbackMessage.textContent =
          'ثبات الوزن أمر طبيعي في رحلة النزول. لكسر الثبات وتحريك الحرق، اختر أحد التعديلين على خطتك:';
        cutCaloriesTipBtn.textContent = 'قلّل ١٥٠ سعرة';
        boostStepsTipBtn.textContent = 'ارفع الخطوات ١,٥٠٠';
      }

      plateauActions.classList.remove('hidden');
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
  });

  cutCaloriesTipBtn.addEventListener('click', () => {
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

  if (state.setupComplete) {
    renderMainDashboard();
    showScreen('main-app');
  } else {
    showScreen('step-1');
  }
});