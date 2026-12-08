(() => {
  const LEGACY_STORAGE_KEY = 'wazna_state_v1';
  const USERS_INDEX_KEY = 'wazna_phones_index_v1';
  const ACTIVE_USER_KEY = 'wazna_active_phone_v1';
  const GROQ_API_KEY_STORAGE = 'wazna_groq_api_key_v1';
  const GROQ_MODEL = 'openai/gpt-oss-120b';
  const SUPABASE_URL = 'https://fsoqumyagjkambcbdiqu.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_9dA1Ul97bsMOT_Nzr1ptwg_JKeN6eer';
  const COACH_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/coach-chat`;
  const WEEKDAY_NAMES_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  const GOAL_NAMES = {
    fat_loss: 'خسارة دهون',
    maintain: 'ثبات الوزن',
    muscle_gain: 'زيادة عضل'
  };

  const TRAINING_NAMES = {
    cardio: 'كارديو',
    strength: 'حديد',
    mixed: 'مكس'
  };

  function normalizePhone(raw) {
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    const easternDigits = '۰۱۲۳۴۵۶۷۸۹';
    let str = String(raw || '').trim();

    for (let i = 0; i < 10; i += 1) {
      str = str.replaceAll(arabicDigits[i], String(i));
      str = str.replaceAll(easternDigits[i], String(i));
    }

    let digits = str.replace(/\D/g, '');
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (digits.startsWith('9665') && digits.length === 12) {
      digits = `0${digits.slice(3)}`;
    }
    return digits;
  }

  function getPhoneStorageKey(phone) {
    return `wazna_phone_state_v1_${phone}`;
  }

  function loadPhonesIndex() {
    try {
      const raw = localStorage.getItem(USERS_INDEX_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function registerPhoneInIndex(phone) {
    if (!phone) return;
    const list = loadPhonesIndex();
    if (!list.includes(phone)) {
      list.unshift(phone);
      localStorage.setItem(USERS_INDEX_KEY, JSON.stringify(list));
    }
  }

  function getActivePhone() {
    try {
      return normalizePhone(localStorage.getItem(ACTIVE_USER_KEY) || '');
    } catch {
      return '';
    }
  }

  function setActivePhone(phone) {
    try {
      const clean = normalizePhone(phone);
      if (clean) {
        localStorage.setItem(ACTIVE_USER_KEY, clean);
        registerPhoneInIndex(clean);
      } else {
        localStorage.removeItem(ACTIVE_USER_KEY);
      }
    } catch {
      // تجاهل أخطاء التخزين
    }
  }

  function toDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDateKey(baseKey, offsetDays) {
    const [y, m, d] = baseKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d + offsetDays);
    return toDateKey(dt);
  }

  function formatArabicDateLabel(dateKey) {
    const todayKey = toDateKey(new Date());
    if (dateKey === todayKey) return 'اليوم';
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `${WEEKDAY_NAMES_AR[dt.getDay()]} ${d}/${m}`;
  }

  function createDefaultState(phone = '') {
    const todayKey = toDateKey(new Date());
    return {
      phone,
      hideSavedPhoneLabel: true,
      isConfigured: false,
      userName: '',
      gender: 'male',
      age: 24,
      height: 172,
      currentWeight: 88,
      startWeight: 88,
      targetWeight: 78,
      activityMultiplier: 1.375,
      goal: 'fat_loss',
      training: 'strength',
      dailyTargetCalories: 2200,
      protein: 150,
      carbs: 220,
      fats: 65,
      targetWaterLiters: 2.9,
      targetSteps: 8000,
      targetSleepHours: 7.5,
      dailyLogs: {
        [todayKey]: {
          calories: 0,
          steps: 0,
          waterLiters: 0,
          meals: []
        }
      },
      weightHistory: [
        { weight: 88, date: todayKey, note: 'الوزن الابتدائي' }
      ],
      lastWeightChangeDate: null,
      plateauAdviceDismissed: false
    };
  }

  function mergeStateWithDefaults(parsed, phone = '') {
    const fallback = createDefaultState(phone);
    const merged = {
      ...fallback,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
      phone: normalizePhone(parsed?.phone || phone),
      hideSavedPhoneLabel: true,
      userName: typeof parsed?.userName === 'string' ? parsed.userName : '',
      dailyLogs: parsed && typeof parsed.dailyLogs === 'object' && parsed.dailyLogs !== null
        ? parsed.dailyLogs
        : fallback.dailyLogs,
      weightHistory: Array.isArray(parsed?.weightHistory) && parsed.weightHistory.length > 0
        ? parsed.weightHistory
        : fallback.weightHistory
    };

    const todayKey = toDateKey(new Date());
    if (!merged.dailyLogs[todayKey]) {
      merged.dailyLogs[todayKey] = { calories: 0, steps: 0, waterLiters: 0, meals: [] };
    }
    return merged;
  }

  function loadStateForPhone(phone) {
    const cleanPhone = normalizePhone(phone);
    try {
      if (cleanPhone) {
        const raw = localStorage.getItem(getPhoneStorageKey(cleanPhone));
        if (raw) {
          return mergeStateWithDefaults(JSON.parse(raw), cleanPhone);
        }
      }

      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw);
        const migrated = mergeStateWithDefaults(legacyParsed, cleanPhone);
        if (cleanPhone) {
          localStorage.setItem(getPhoneStorageKey(cleanPhone), JSON.stringify(migrated));
        }
        return migrated;
      }

      return createDefaultState(cleanPhone);
    } catch {
      return createDefaultState(cleanPhone);
    }
  }

  function hasCloudConfig() {
    return Boolean(
      SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_ANON_KEY.startsWith('ضع_')
    );
  }

  async function syncStateToCloud(targetState = state) {
    const cleanPhone = normalizePhone(targetState?.phone || activePhone);
    if (!cleanPhone || !hasCloudConfig()) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/wazna_profiles?on_conflict=phone`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Prefer': 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify([{
          phone: cleanPhone,
          state_json: targetState,
          updated_at: new Date().toISOString()
        }])
      });
    } catch {
      // يبقى الحفظ المحلي شغالاً دون تعطيل التجربة
    }
  }

  async function fetchCloudStateForPhone(phone) {
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone || !hasCloudConfig()) return null;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/wazna_profiles?phone=eq.${encodeURIComponent(cleanPhone)}&select=state_json&limit=1`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.state_json) {
        return mergeStateWithDefaults(rows[0].state_json, cleanPhone);
      }
      return null;
    } catch {
      return null;
    }
  }

  async function deleteCloudStateForPhone(phone) {
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone || !hasCloudConfig()) return;
    try {
      await fetch(
        `${SUPABASE_URL}/rest/v1/wazna_profiles?phone=eq.${encodeURIComponent(cleanPhone)}`,
        {
          method: 'DELETE',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
    } catch {
      // تجاهل أخطاء الشبكة
    }
  }

  let activePhone = getActivePhone();
  let state = loadStateForPhone(activePhone);
  let selectedDateKey = toDateKey(new Date());
  let showPostSetupGuide = false;

  function saveState() {
    const cleanPhone = normalizePhone(state.phone || activePhone);
    if (cleanPhone) {
      activePhone = cleanPhone;
      state.phone = cleanPhone;
      state.hideSavedPhoneLabel = true;
      setActivePhone(cleanPhone);
      localStorage.setItem(getPhoneStorageKey(cleanPhone), JSON.stringify(state));
      void syncStateToCloud(state);
    }
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(state));
  }

  async function hydratePhoneFromCloudIfExists(phone) {
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) return false;
    const cloudState = await fetchCloudStateForPhone(cleanPhone);
    if (cloudState && cloudState.isConfigured) {
      activePhone = cleanPhone;
      state = cloudState;
      setActivePhone(cleanPhone);
      localStorage.setItem(getPhoneStorageKey(cleanPhone), JSON.stringify(state));
      localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(state));
      return true;
    }
    return false;
  }

  function ensureDayLog(dateKey) {
    if (!state.dailyLogs[dateKey]) {
      state.dailyLogs[dateKey] = {
        calories: 0,
        steps: 0,
        waterLiters: 0,
        meals: []
      };
    }
    const log = state.dailyLogs[dateKey];
    log.calories = Number(log.calories) || 0;
    log.steps = Number(log.steps) || 0;
    log.waterLiters = Number(log.waterLiters) || 0;
    if (!Array.isArray(log.meals)) log.meals = [];
    return log;
  }

  function getDayCalories(dateKey) {
    return ensureDayLog(dateKey).calories;
  }

  function getWeeklyCaloriesTotal(centerKey) {
    let total = 0;
    for (let offset = -3; offset <= 3; offset += 1) {
      total += getDayCalories(shiftDateKey(centerKey, offset));
    }
    return total;
  }

  function calculateBMR(gender, weight, height, age) {
    const base = 10 * weight + 6.25 * height - 5 * age;
    return gender === 'female' ? base - 161 : base + 5;
  }

  function getGoalCalories(tdee, goal) {
    if (goal === 'fat_loss') return Math.max(1200, Math.round(tdee - 450));
    if (goal === 'muscle_gain') return Math.round(tdee + 250);
    return Math.round(tdee);
  }

  function calculateMacros(calories, goal, training, weight) {
    let proteinFactor = 1.7;
    if (goal === 'fat_loss') proteinFactor = training === 'strength' ? 2.0 : 1.8;
    else if (goal === 'muscle_gain') proteinFactor = training === 'strength' ? 2.1 : 1.9;
    else proteinFactor = training === 'strength' ? 1.8 : 1.6;

    const protein = Math.max(80, Math.round(weight * proteinFactor));
    const fatRatio = training === 'cardio' ? 0.24 : 0.27;
    const fats = Math.max(40, Math.round((calories * fatRatio) / 9));
    const remainingCals = Math.max(200, calories - (protein * 4 + fats * 9));
    const carbs = Math.max(50, Math.round(remainingCals / 4));

    return { protein, carbs, fats };
  }

  function calculateDailyExtras(weight, training) {
    const waterFromWeight = weight * 0.033;
    const trainingWaterBonus = training === 'cardio' ? 0.5 : training === 'mixed' ? 0.35 : 0.25;
    const targetWaterLiters = Math.min(4.5, Math.max(2.0, Number((waterFromWeight + trainingWaterBonus).toFixed(1))));

    let targetSteps = 8000;
    if (training === 'cardio') targetSteps = 10000;
    else if (training === 'mixed') targetSteps = 9000;

    const targetSleepHours = training === 'strength' ? 8 : 7.5;

    return { targetWaterLiters, targetSteps, targetSleepHours };
  }

  function getTrainingPlanSummary(goal, training) {
    const goalLabel = GOAL_NAMES[goal] || 'خسارة دهون';
    const trainingLabel = TRAINING_NAMES[training] || 'حديد';

    const descriptions = {
      fat_loss_strength: 'التركيز على عجز سعرات مدروس مع تمرين حديد وبروتين مرتفع للحفاظ على الكتلة العضلية أثناء نزول الوزن.',
      fat_loss_cardio: 'الدمج بين عجز السعرات والكارديو المنتظم لرفع الصرف الطاقي اليومي وتحسين اللياقة.',
      fat_loss_mixed: 'توازن عملي بين المقاومة والكارديو مع عجز سعرات معتدل يسهل الاستمرار عليه.',
      maintain_strength: 'سعرات الثبات مع حديد للحفاظ على الوزن الحالي وتحسين القوة والشكل العام.',
      maintain_cardio: 'سعرات الثبات مع كارديو لدعم صحة القلب والقدرة التحملية.',
      maintain_mixed: 'سعرات الثبات مع مزيج الحديد والكارديو للحفاظ على اللياقة والوزن.',
      muscle_gain_strength: 'فائض سعرات محسوب مع تركيز على الحديد وتدرج الأحمال لدعم نمو العضلات.',
      muscle_gain_cardio: 'فائض سعرات خفيف مع كارديو معتدل لتقليل تراكم الدهون الزائدة.',
      muscle_gain_mixed: 'فائض سعرات مدروس مع مزيج الحديد والكارديو لبناء عضلي متوازن.'
    };

    const paceMap = {
      fat_loss: 'نزول أسبوعي متوقع: 0.4 - 0.7 كجم',
      maintain: 'الحفاظ على الوزن ضمن ±0.3 كجم',
      muscle_gain: 'زيادة أسبوعية متوقعة: 0.2 - 0.4 كجم'
    };

    return {
      title: `${goalLabel} + ${trainingLabel}`,
      pace: paceMap[goal] || '',
      desc: descriptions[`${goal}_${training}`] || descriptions.fat_loss_strength
    };
  }

  function getDraftMetrics() {
    const gender = state.gender || 'male';
    const age = Number(state.age) > 0 ? Number(state.age) : 24;
    const height = Number(state.height) > 0 ? Number(state.height) : 172;
    const weight = Number(state.currentWeight) > 0 ? Number(state.currentWeight) : 88;
    const activity = Number(state.activityMultiplier) > 0 ? Number(state.activityMultiplier) : 1.375;
    const goal = state.goal || 'fat_loss';
    const training = state.training || 'strength';

    const bmr = calculateBMR(gender, weight, height, age);
    const tdee = Math.round(bmr * activity);
    const fatLossCal = getGoalCalories(tdee, 'fat_loss');
    const maintainCal = getGoalCalories(tdee, 'maintain');
    const muscleGainCal = getGoalCalories(tdee, 'muscle_gain');
    const targetCalories = getGoalCalories(tdee, goal);
    const macros = calculateMacros(targetCalories, goal, training, weight);
    const extras = calculateDailyExtras(weight, training);

    return {
      bmr,
      tdee,
      fatLossCal,
      maintainCal,
      muscleGainCal,
      targetCalories,
      ...macros,
      ...extras
    };
  }

  const splashScreen = document.getElementById('splashScreen');
  const appShell = document.getElementById('appShell');
  const step1Screen = document.getElementById('step1Screen');
  const step2Screen = document.getElementById('step2Screen');
  const step3Screen = document.getElementById('step3Screen');
  const mainAppScreen = document.getElementById('mainAppScreen');

  function showFlowStep(stepNumber) {
    appShell.classList.remove('hidden');
    step1Screen.classList.toggle('hidden', stepNumber !== 1);
    step2Screen.classList.toggle('hidden', stepNumber !== 2);
    step3Screen.classList.toggle('hidden', stepNumber !== 3);
    mainAppScreen.classList.add('hidden');

    if (stepNumber === 1) syncStep1InputsFromState();
    if (stepNumber === 2) renderStep2();
    if (stepNumber === 3) renderStep3();
  }

  function showMainApp() {
    appShell.classList.remove('hidden');
    step1Screen.classList.add('hidden');
    step2Screen.classList.add('hidden');
    step3Screen.classList.add('hidden');
    mainAppScreen.classList.remove('hidden');
    renderMainApp();
  }

  function showAlert(el, msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideAlert(el) {
    el.textContent = '';
    el.classList.add('hidden');
  }

  const phoneInput = document.getElementById('phoneInput');
  const nameInput = document.getElementById('nameInput');
  const ageInput = document.getElementById('ageInput');
  const heightInput = document.getElementById('heightInput');
  const weightInput = document.getElementById('weightInput');
  const activitySelect = document.getElementById('activitySelect');
  const step1Alert = document.getElementById('step1Alert');

  function syncStep1InputsFromState() {
    document.querySelectorAll('.gender-option').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gender === state.gender);
    });
    if (phoneInput) phoneInput.value = state.phone || activePhone || '';
    if (nameInput) nameInput.value = state.userName || '';
    ageInput.value = state.age || '';
    heightInput.value = state.height || '';
    weightInput.value = state.currentWeight || '';
    activitySelect.value = String(state.activityMultiplier || 1.375);
  }

  if (phoneInput) {
    phoneInput.addEventListener('blur', async () => {
      const candidate = normalizePhone(phoneInput.value);
      if (!candidate || candidate.length < 8) return;

      const existingRaw = localStorage.getItem(getPhoneStorageKey(candidate));
      if (existingRaw) {
        activePhone = candidate;
        state = loadStateForPhone(candidate);
        if (state.isConfigured) {
          setActivePhone(candidate);
          showMainApp();
        } else {
          syncStep1InputsFromState();
        }
        return;
      }

      const loadedCloud = await hydratePhoneFromCloudIfExists(candidate);
      if (loadedCloud) {
        showMainApp();
      }
    });
  }

  document.querySelectorAll('.gender-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.gender = btn.dataset.gender;
      syncStep1InputsFromState();
      if (step2Screen && !step2Screen.classList.contains('hidden')) renderStep2();
    });
  });

  document.getElementById('toStep2Btn').addEventListener('click', async () => {
    const rawPhone = phoneInput ? phoneInput.value : state.phone;
    const cleanPhone = normalizePhone(rawPhone);
    const userName = nameInput ? nameInput.value.trim() : '';
    const age = Number(ageInput.value);
    const height = Number(heightInput.value);
    const weight = Number(weightInput.value);
    const activity = Number(activitySelect.value);

    if (!cleanPhone || cleanPhone.length < 8) {
      showAlert(step1Alert, 'أدخل رقم جوال صحيح لحفظ حسابك.');
      return;
    }
    if (!userName) {
      showAlert(step1Alert, 'اكتب اسمك أولاً.');
      return;
    }
    if (!age || age < 14 || age > 100) {
      showAlert(step1Alert, 'أدخل عمراً صحيحاً بين 14 و100 سنة.');
      return;
    }
    if (!height || height < 120 || height > 230) {
      showAlert(step1Alert, 'أدخل طولاً صحيحاً بالسم بين 120 و230.');
      return;
    }
    if (!weight || weight < 35 || weight > 250) {
      showAlert(step1Alert, 'أدخل وزناً صحيحاً بالكيلوجرام بين 35 و250.');
      return;
    }

    hideAlert(step1Alert);
    if (cleanPhone !== activePhone) {
      const existing = localStorage.getItem(getPhoneStorageKey(cleanPhone));
      if (existing) {
        state = loadStateForPhone(cleanPhone);
      } else {
        const loadedCloud = await hydratePhoneFromCloudIfExists(cleanPhone);
        if (loadedCloud) {
          showMainApp();
          return;
        }
      }
    }

    activePhone = cleanPhone;
    state.phone = cleanPhone;
    state.hideSavedPhoneLabel = true;
    state.userName = userName;
    state.age = age;
    state.height = height;
    state.currentWeight = weight;
    if (!state.isConfigured) {
      state.startWeight = weight;
    }
    state.activityMultiplier = activity;
    saveState();
    showFlowStep(2);
  });

  function renderStep2() {
    const draft = getDraftMetrics();

    document.querySelectorAll('#goalCards .choice-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.goal === state.goal);
    });

    document.getElementById('goalCalFatLoss').textContent = `${draft.fatLossCal} سعرة`;
    document.getElementById('goalCalMaintain').textContent = `${draft.maintainCal} سعرة`;
    document.getElementById('goalCalMuscleGain').textContent = `${draft.muscleGainCal} سعرة`;

    document.querySelectorAll('#trainingPills .pill-choice').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.training === state.training);
    });

    const summary = getTrainingPlanSummary(state.goal, state.training);
    document.getElementById('planTitle').textContent = summary.title;
    document.getElementById('planPace').textContent = summary.pace;
    document.getElementById('planDesc').textContent = summary.desc;

    document.getElementById('previewProtein').textContent = `${draft.protein} جم`;
    document.getElementById('previewCarbs').textContent = `${draft.carbs} جم`;
    document.getElementById('previewFats').textContent = `${draft.fats} جم`;

    document.getElementById('previewWater').textContent = `${draft.targetWaterLiters} لتر`;
    document.getElementById('previewSteps').textContent = draft.targetSteps.toLocaleString('en-US');
    document.getElementById('previewSleep').textContent = `${draft.targetSleepHours} س`;
  }

  document.querySelectorAll('#goalCards .choice-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.goal = card.dataset.goal;
      saveState();
      renderStep2();
    });
  });

  document.querySelectorAll('#trainingPills .pill-choice').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.training = pill.dataset.training;
      saveState();
      renderStep2();
    });
  });

  document.getElementById('backToStep1Btn').addEventListener('click', () => showFlowStep(1));
  document.getElementById('toStep3Btn').addEventListener('click', () => showFlowStep(3));

  const targetWeightInput = document.getElementById('targetWeightInput');
  const step3Alert = document.getElementById('step3Alert');

  function updateStep3Preview() {
    const draft = getDraftMetrics();
    const currentW = Number(state.currentWeight) || 88;
    const rawTarget = Number(targetWeightInput.value);

    document.getElementById('step3CurrentWeight').textContent = `${currentW} كجم`;
    document.getElementById('previewGoalBadge').textContent = GOAL_NAMES[state.goal] || 'خسارة دهون';
    document.getElementById('previewTargetCal').textContent = `${draft.targetCalories}`;

    if (!rawTarget || rawTarget < 35 || rawTarget > 250) {
      document.getElementById('previewDeltaText').textContent = 'أدخل وزنك المستهدف لمعاينة الفرق';
      return;
    }

    const diff = Number((currentW - rawTarget).toFixed(1));
    if (diff > 0) {
      document.getElementById('previewDeltaText').textContent = `المطلوب خسارته للوصول للهدف: ${diff} كجم`;
    } else if (diff < 0) {
      document.getElementById('previewDeltaText').textContent = `المطلوب زيادته للوصول للهدف: ${Math.abs(diff)} كجم`;
    } else {
      document.getElementById('previewDeltaText').textContent = 'وزنك الحالي يطابق وزنك المستهدف';
    }
  }

  function renderStep3() {
    hideAlert(step3Alert);
    targetWeightInput.value = state.targetWeight || '';
    updateStep3Preview();
  }

  targetWeightInput.addEventListener('input', updateStep3Preview);
  document.getElementById('backToStep2Btn').addEventListener('click', () => showFlowStep(2));

  document.getElementById('finishSetupBtn').addEventListener('click', () => {
    const targetW = Number(targetWeightInput.value);
    if (!targetW || targetW < 35 || targetW > 250) {
      showAlert(step3Alert, 'أدخل وزناً مستهدفاً صحيحاً بين 35 و250 كجم.');
      return;
    }

    const draft = getDraftMetrics();
    const todayKey = toDateKey(new Date());

    state.targetWeight = targetW;
    state.dailyTargetCalories = draft.targetCalories;
    state.protein = draft.protein;
    state.carbs = draft.carbs;
    state.fats = draft.fats;
    state.targetWaterLiters = draft.targetWaterLiters;
    state.targetSteps = draft.targetSteps;
    state.targetSleepHours = draft.targetSleepHours;

    if (!state.isConfigured) {
      state.startWeight = state.currentWeight;
      state.weightHistory = [
        { weight: state.currentWeight, date: todayKey, note: 'بداية الخطة' }
      ];
    }

    state.isConfigured = true;
    state.hideSavedPhoneLabel = true;
    state.plateauAdviceDismissed = false;
    selectedDateKey = todayKey;
    showPostSetupGuide = true;
    saveState();
    showMainApp();
  });

  function calculateWeightProgressPercent() {
    const start = Number(state.startWeight);
    const current = Number(state.currentWeight);
    const target = Number(state.targetWeight);

    if (!Number.isFinite(start) || !Number.isFinite(current) || !Number.isFinite(target)) return 0;
    const totalDistance = Math.abs(start - target);
    if (totalDistance === 0) return 100;

    const achieved = state.goal === 'muscle_gain' || target > start
      ? current - start
      : start - current;

    return Math.max(0, Math.min(100, Math.round((achieved / totalDistance) * 100)));
  }

  function renderDatesStrip() {
    const strip = document.getElementById('datesStrip');
    const dayLabelEl = document.getElementById('selectedDayLabel');
    const dayCalBadge = document.getElementById('selectedDayCalBadge');
    if (!strip || !dayLabelEl || !dayCalBadge) return;

    const selectedCals = getDayCalories(selectedDateKey);
    const targetCals = Number(state.dailyTargetCalories) || 0;
    dayLabelEl.textContent = `اليوم المحدّد: ${formatArabicDateLabel(selectedDateKey)}`;
    dayCalBadge.textContent = `${selectedCals} / ${targetCals} سعرة`;
    dayCalBadge.classList.toggle('over-limit', targetCals > 0 && selectedCals > targetCals);

    strip.replaceChildren();
    for (let offset = -3; offset <= 3; offset += 1) {
      const dateKey = shiftDateKey(selectedDateKey, offset);
      const [y, m, d] = dateKey.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const cals = getDayCalories(dateKey);

      const box = document.createElement('button');
      box.type = 'button';
      box.className = `date-box${dateKey === selectedDateKey ? ' active' : ''}`;
      box.setAttribute('aria-label', `${formatArabicDateLabel(dateKey)} — ${cals} سعرة`);

      const calRow = document.createElement('span');
      calRow.className = `date-cal-row${cals > 0 ? ' has-cal' : ''}`;

      const calNum = document.createElement('span');
      calNum.className = 'date-cal-num';
      calNum.textContent = String(cals);

      const calUnit = document.createElement('span');
      calUnit.className = 'date-cal-unit';
      calUnit.textContent = 'سعرة';

      calRow.append(calNum, calUnit);

      const numEl = document.createElement('span');
      numEl.className = 'date-num';
      numEl.textContent = String(d);

      const weekdayEl = document.createElement('span');
      weekdayEl.className = 'date-weekday';
      weekdayEl.textContent = WEEKDAY_NAMES_AR[dt.getDay()];

      box.append(calRow, numEl, weekdayEl);
      box.addEventListener('click', () => {
        selectedDateKey = dateKey;
        renderMainApp();
      });
      strip.appendChild(box);
    }
  }

  function renderMainApp() {
    const dayLog = ensureDayLog(selectedDateKey);
    const currentW = Number(state.currentWeight) || 0;
    const targetW = Number(state.targetWeight) || 0;
    const remainingW = Math.abs(Number((currentW - targetW).toFixed(1)));
    const progressPct = calculateWeightProgressPercent();
    const weeklyCals = getWeeklyCaloriesTotal(selectedDateKey);

    document.getElementById('homeGoalTitle').textContent = GOAL_NAMES[state.goal] || 'خسارة دهون';
    const greetingPrefix = state.userName ? `أهلاً ${state.userName} • ` : '';
    document.getElementById('homeSubLabel').textContent = `${greetingPrefix}تدريب ${TRAINING_NAMES[state.training] || 'حديد'} • ${formatArabicDateLabel(selectedDateKey)}`;

    const accountLabelEl = document.getElementById('currentAccountLabel');
    if (accountLabelEl) {
      accountLabelEl.textContent = '';
      accountLabelEl.classList.add('hidden');
      accountLabelEl.remove();
    }

    document.getElementById('heroCurrentWeight').textContent = `${currentW}`;
    document.getElementById('heroRemainingText').textContent = remainingW === 0 ? 'تم الوصول للهدف' : `متبقي ${remainingW} كجم`;
    document.getElementById('heroGoalFooter').textContent = `الهدف: ${targetW} كجم (${progressPct}%)`;
    document.getElementById('heroProgressFill').style.width = `${progressPct}%`;

    renderDatesStrip();

    const guideEl = document.getElementById('postSetupGuide');
    if (showPostSetupGuide) {
      guideEl.classList.remove('hidden');
      document.getElementById('guideTargetsLine').textContent = `هدفك اليومي: ${state.dailyTargetCalories} سعرة • بروتين ${state.protein} جم`;
      document.getElementById('guideDescText').textContent = `تم ضبط خطتك لـ (${GOAL_NAMES[state.goal]}) مع تدريب (${TRAINING_NAMES[state.training]}). سجّل وجباتك وخطواتك والماء لتتابع تقدمك يومياً.`;
    } else {
      guideEl.classList.add('hidden');
    }

    document.getElementById('homeCaloriesValue').textContent = `${dayLog.calories}`;
    document.getElementById('homeCaloriesTarget').textContent = `من ${state.dailyTargetCalories}`;

    document.getElementById('homeStepsValue').textContent = dayLog.steps.toLocaleString('en-US');
    document.getElementById('homeStepsTarget').textContent = `من ${Number(state.targetSteps).toLocaleString('en-US')}`;

    document.getElementById('homeWaterValue').textContent = `${dayLog.waterLiters}`;
    document.getElementById('homeWaterTarget').textContent = `من ${state.targetWaterLiters} لتر`;

    document.getElementById('homeWeeklyCalText').textContent = `مجموع ٧ أيام: ${weeklyCals.toLocaleString('en-US')} سعرة`;
    document.getElementById('homeMacroSummary').textContent = `بروتين ${state.protein} جم • كارب ${state.carbs} جم • دهون ${state.fats} جم`;
    document.getElementById('homeSleepSummary').textContent = `النوم المستهدف: ${state.targetSleepHours} ساعات يومياً`;

    renderMealsTab();
    renderProgressTab();
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.getElementById('tabHome').classList.toggle('hidden', tabName !== 'home');
    document.getElementById('tabMeals').classList.toggle('hidden', tabName !== 'meals');
    document.getElementById('tabProgress').classList.toggle('hidden', tabName !== 'progress');
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  document.getElementById('guideStartLoggingBtn').addEventListener('click', () => {
    showPostSetupGuide = false;
    renderMainApp();
    switchTab('meals');
  });

  document.getElementById('homeLogMealBtn').addEventListener('click', () => {
    showPostSetupGuide = false;
    switchTab('meals');
  });

  document.getElementById('mealsQuickAddBtn').addEventListener('click', () => {
    document.getElementById('mealNameInput').focus();
  });

  document.getElementById('recalcBtn').addEventListener('click', () => {
    syncStep1InputsFromState();
    showFlowStep(1);
  });

  const switchUserBtn = document.getElementById('switchUserBtn');
  if (switchUserBtn) {
    switchUserBtn.addEventListener('click', async () => {
      const phones = loadPhonesIndex().filter((p) => p && p !== activePhone);
      const hint = phones.length > 0 ? ` (الأرقام المسجلة سابقاً: ${phones.join(', ')})` : '';
      const input = prompt(`أدخل رقم الجوال للتبديل أو إنشاء حساب جديد${hint}:`);
      if (!input) return;
      const clean = normalizePhone(input);
      if (!clean || clean.length < 8) return;

      activePhone = clean;
      state = loadStateForPhone(clean);
      state.hideSavedPhoneLabel = true;
      setActivePhone(clean);
      selectedDateKey = toDateKey(new Date());
      showPostSetupGuide = false;

      if (!state.isConfigured) {
        await hydratePhoneFromCloudIfExists(clean);
      }

      if (state.isConfigured) {
        saveState();
        showMainApp();
      } else {
        syncStep1InputsFromState();
        showFlowStep(1);
      }
    });
  }

  const exportBackupBtn = document.getElementById('exportBackupBtn');
  if (exportBackupBtn) {
    exportBackupBtn.addEventListener('click', () => {
      const payload = {
        app: 'wazna',
        exportedAt: new Date().toISOString(),
        phone: state.phone || activePhone || 'user',
        state
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wazna-${payload.phone}-${toDateKey(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  const importBackupBtn = document.getElementById('importBackupBtn');
  const importBackupFileInput = document.getElementById('importBackupFileInput');
  if (importBackupBtn && importBackupFileInput) {
    importBackupBtn.addEventListener('click', () => {
      importBackupFileInput.click();
    });

    importBackupFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const importedState = parsed && parsed.state ? parsed.state : parsed;
          const targetPhone = normalizePhone(parsed?.phone || importedState?.phone || activePhone || '0500000000');
          activePhone = targetPhone;
          state = mergeStateWithDefaults(importedState, targetPhone);
          state.isConfigured = true;
          state.hideSavedPhoneLabel = true;
          saveState();
          showMainApp();
        } catch {
          // تجاهل الملف التالف
        }
        importBackupFileInput.value = '';
      };
      reader.readAsText(file);
    });
  }

  document.getElementById('resetAllBtn').addEventListener('click', async () => {
    const cleanPhone = normalizePhone(state.phone || activePhone);
    if (cleanPhone) {
      localStorage.removeItem(getPhoneStorageKey(cleanPhone));
      await deleteCloudStateForPhone(cleanPhone);
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    state = createDefaultState(cleanPhone);
    selectedDateKey = toDateKey(new Date());
    showPostSetupGuide = false;
    syncStep1InputsFromState();
    showFlowStep(1);
  });

  const mealAlert = document.getElementById('mealAlert');
  const mealNameInput = document.getElementById('mealNameInput');
  const mealCalInput = document.getElementById('mealCalInput');
  const mealProteinInput = document.getElementById('mealProteinInput');
  const mealCarbsInput = document.getElementById('mealCarbsInput');
  const mealFatsInput = document.getElementById('mealFatsInput');

  function renderMealsTab() {
    const dayLog = ensureDayLog(selectedDateKey);
    const remaining = Math.max(0, Number(state.dailyTargetCalories) - dayLog.calories);

    document.getElementById('mealsRemainingText').textContent = `المتبقي (${formatArabicDateLabel(selectedDateKey)}): ${remaining} سعرة`;
    document.getElementById('mealsTargetSummary').textContent = `الهدف اليومي: ${state.dailyTargetCalories} سعرة • المسجل: ${dayLog.calories} سعرة`;
    document.getElementById('mealsMacroSummary').textContent = `بروتين ${state.protein} جم • كارب ${state.carbs} جم • دهون ${state.fats} جم`;

    const listEl = document.getElementById('loggedMealsList');
    listEl.replaceChildren();

    if (dayLog.meals.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'logged-item';
      empty.textContent = 'لا توجد وجبات مسجلة لهذا اليوم بعد.';
      listEl.appendChild(empty);
      return;
    }

    dayLog.meals.forEach((meal) => {
      const row = document.createElement('div');
      row.className = 'logged-item';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = meal.name;
      const details = document.createElement('div');
      details.style.fontSize = '12px';
      details.style.color = 'var(--muted)';
      details.textContent = `بروتين ${meal.protein || 0} جم • كارب ${meal.carbs || 0} جم • دهون ${meal.fats || 0} جم`;
      info.append(title, details);

      const calBadge = document.createElement('span');
      calBadge.className = 'history-tag';
      calBadge.textContent = `${meal.calories} سعرة`;

      row.append(info, calBadge);
      listEl.appendChild(row);
    });
  }

  document.getElementById('addMealBtn').addEventListener('click', () => {
    const name = mealNameInput.value.trim();
    const calories = Number(mealCalInput.value);
    const protein = Number(mealProteinInput.value) || 0;
    const carbs = Number(mealCarbsInput.value) || 0;
    const fats = Number(mealFatsInput.value) || 0;

    if (!name) {
      showAlert(mealAlert, 'اكتب اسم الوجبة.');
      return;
    }
    if (!calories || calories <= 0 || calories > 5000) {
      showAlert(mealAlert, 'أدخل سعرات صحيحة للوجبة.');
      return;
    }

    hideAlert(mealAlert);
    const dayLog = ensureDayLog(selectedDateKey);
    dayLog.meals.unshift({ name, calories, protein, carbs, fats });
    dayLog.calories += calories;

    mealNameInput.value = '';
    mealCalInput.value = '';
    mealProteinInput.value = '';
    mealCarbsInput.value = '';
    mealFatsInput.value = '';

    showPostSetupGuide = false;
    saveState();
    renderMainApp();
  });

  document.getElementById('clearDayMealsBtn').addEventListener('click', () => {
    const dayLog = ensureDayLog(selectedDateKey);
    dayLog.meals = [];
    dayLog.calories = 0;
    saveState();
    renderMainApp();
  });

  let activeModalMetric = null;
  const manualModal = document.getElementById('manualModal');
  const modalAlert = document.getElementById('modalAlert');
  const manualInputValue = document.getElementById('manualInputValue');

  function openManualModal(metric) {
    activeModalMetric = metric;
    hideAlert(modalAlert);
    manualInputValue.value = '';

    const dayLabel = formatArabicDateLabel(selectedDateKey);
    if (metric === 'calories') {
      document.getElementById('manualModalTitle').textContent = 'إضافة سعرات يدوية';
      document.getElementById('manualModalSubtitle').textContent = `اليوم: ${dayLabel} — الحالي: ${getDayCalories(selectedDateKey)} سعرة`;
      document.getElementById('manualInputLabel').textContent = 'السعرات المضافة';
    } else if (metric === 'steps') {
      const curSteps = ensureDayLog(selectedDateKey).steps;
      document.getElementById('manualModalTitle').textContent = 'إضافة خطوات';
      document.getElementById('manualModalSubtitle').textContent = `اليوم: ${dayLabel} — الحالي: ${curSteps.toLocaleString('en-US')} خطوة`;
      document.getElementById('manualInputLabel').textContent = 'عدد الخطوات المضافة';
    } else if (metric === 'water') {
      const curWater = ensureDayLog(selectedDateKey).waterLiters;
      document.getElementById('manualModalTitle').textContent = 'إضافة ماء (لتر)';
      document.getElementById('manualModalSubtitle').textContent = `اليوم: ${dayLabel} — الحالي: ${curWater} لتر`;
      document.getElementById('manualInputLabel').textContent = 'الكمية باللتر (مثال: 0.5)';
    }

    manualModal.classList.remove('hidden');
    manualInputValue.focus();
  }

  function closeManualModal() {
    manualModal.classList.add('hidden');
    activeModalMetric = null;
  }

  document.getElementById('openCaloriesModalBtn').addEventListener('click', () => openManualModal('calories'));
  document.getElementById('openStepsModalBtn').addEventListener('click', () => openManualModal('steps'));
  document.getElementById('openWaterModalBtn').addEventListener('click', () => openManualModal('water'));
  document.getElementById('closeManualModalBtn').addEventListener('click', closeManualModal);

  document.getElementById('saveManualBtn').addEventListener('click', () => {
    const val = Number(manualInputValue.value);
    if (!Number.isFinite(val) || val <= 0) {
      showAlert(modalAlert, 'أدخل قيمة أكبر من صفر.');
      return;
    }

    const dayLog = ensureDayLog(selectedDateKey);
    if (activeModalMetric === 'calories') {
      dayLog.calories += Math.round(val);
      dayLog.meals.unshift({
        name: 'تسجيل سعرات يدوي',
        calories: Math.round(val),
        protein: 0,
        carbs: 0,
        fats: 0
      });
    } else if (activeModalMetric === 'steps') {
      dayLog.steps += Math.round(val);
    } else if (activeModalMetric === 'water') {
      dayLog.waterLiters = Number((dayLog.waterLiters + val).toFixed(2));
    }

    showPostSetupGuide = false;
    saveState();
    renderMainApp();
    closeManualModal();
  });

  document.getElementById('resetMetricBtn').addEventListener('click', () => {
    const dayLog = ensureDayLog(selectedDateKey);
    if (activeModalMetric === 'calories') {
      dayLog.calories = 0;
      dayLog.meals = [];
    } else if (activeModalMetric === 'steps') {
      dayLog.steps = 0;
    } else if (activeModalMetric === 'water') {
      dayLog.waterLiters = 0;
    }

    saveState();
    renderMainApp();
    closeManualModal();
  });

  const progressAlert = document.getElementById('progressAlert');
  const newWeightInput = document.getElementById('newWeightInput');

  function isWeightPlateau() {
    if (state.plateauAdviceDismissed) return false;
    const currentW = Number(state.currentWeight);
    const targetW = Number(state.targetWeight);
    if (!currentW || !targetW) return false;
    if (state.goal === 'fat_loss' && currentW <= targetW) return false;
    if (state.goal === 'muscle_gain' && currentW >= targetW) return false;

    const history = state.weightHistory || [];
    if (history.length < 2) return false;

    const latest = history[0];
    const previous = history[1];
    const diff = Math.abs(Number(latest.weight) - Number(previous.weight));
    if (diff > 0.2) return false;

    const d1 = new Date(latest.date);
    const d2 = new Date(previous.date);
    const daysApart = Math.round(Math.abs(d1 - d2) / (1000 * 60 * 60 * 24));
    return daysApart >= 7;
  }

  function renderProgressTab() {
    const currentW = Number(state.currentWeight) || 0;
    const targetW = Number(state.targetWeight) || 0;
    const diff = Number((currentW - targetW).toFixed(1));
    const progressPct = calculateWeightProgressPercent();

    document.getElementById('progCurrentWeight').textContent = `${currentW}`;
    document.getElementById('progMiniCurrent').textContent = `الحالي: ${currentW} كجم`;
    document.getElementById('progTargetFooter').textContent = `الهدف: ${targetW} كجم (${progressPct}%)`;
    document.getElementById('progBarFill').style.width = `${progressPct}%`;
    document.getElementById('progDiffBadge').textContent = diff > 0 ? `متبقي ${diff} كجم` : diff < 0 ? `أقل من الهدف بـ ${Math.abs(diff)} كجم` : 'وصلت للهدف';

    const feedbackCard = document.getElementById('smartFeedbackCard');
    const feedbackBadge = document.getElementById('feedbackBadge');
    const feedbackTitle = document.getElementById('feedbackTitle');
    const feedbackText = document.getElementById('feedbackText');
    const plateauActions = document.getElementById('plateauActions');

    if (isWeightPlateau()) {
      feedbackCard.classList.remove('positive');
      feedbackBadge.textContent = 'تنبيه ثبات الوزن';
      feedbackTitle.textContent = 'يبدو أن الوزن ثابت منذ أسبوع أو أكثر';
      feedbackText.textContent = 'يمكنك كسر الثبات بخفض ١٥٠ سعرة يومياً أو زيادة ٢٠٠٠ خطوة يومية مع الاستمرار على البروتين.';
      plateauActions.classList.remove('hidden');
    } else {
      feedbackCard.classList.add('positive');
      feedbackBadge.textContent = 'تقييم ذكي';
      feedbackTitle.textContent = 'المسار جيد ومستقر';
      feedbackText.textContent = `الالتزام بالسعرات اليومية (${state.dailyTargetCalories} سعرة) والماء (${state.targetWaterLiters} لتر) يبقي تقدمك ثابتاً دون حرمان مفرط.`;
      plateauActions.classList.add('hidden');
    }

    const histList = document.getElementById('weightHistoryList');
    histList.replaceChildren();
    (state.weightHistory || []).slice(0, 8).forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'logged-item';

      const left = document.createElement('div');
      const wText = document.createElement('strong');
      wText.textContent = `${entry.weight} كجم`;
      const noteText = document.createElement('div');
      noteText.style.fontSize = '12px';
      noteText.style.color = 'var(--muted)';
      noteText.textContent = entry.note || 'تحديث وزن';
      left.append(wText, noteText);

      const dateTag = document.createElement('span');
      dateTag.className = 'history-tag';
      dateTag.textContent = entry.date;

      row.append(left, dateTag);
      histList.appendChild(row);
    });
  }

  document.getElementById('updateWeightBtn').addEventListener('click', () => {
    const newW = Number(newWeightInput.value);
    if (!newW || newW < 35 || newW > 250) {
      showAlert(progressAlert, 'أدخل وزناً صحيحاً بين 35 و250 كجم.');
      return;
    }

    hideAlert(progressAlert);
    const todayKey = toDateKey(new Date());
    const prevW = Number(state.currentWeight);
    state.currentWeight = newW;
    state.plateauAdviceDismissed = false;

    const delta = Number((newW - prevW).toFixed(1));
    let note = 'تحديث وزن';
    if (delta < 0) note = `نزول ${Math.abs(delta)} كجم`;
    else if (delta > 0) note = `زيادة ${delta} كجم`;
    else note = 'ثبات الوزن';

    state.weightHistory.unshift({
      weight: newW,
      date: todayKey,
      note
    });

    newWeightInput.value = '';
    saveState();
    renderMainApp();
  });

  document.getElementById('applyPlateauCutBtn').addEventListener('click', () => {
    state.dailyTargetCalories = Math.max(1200, Number(state.dailyTargetCalories) - 150);
    const macros = calculateMacros(state.dailyTargetCalories, state.goal, state.training, state.currentWeight);
    state.protein = macros.protein;
    state.carbs = macros.carbs;
    state.fats = macros.fats;
    state.plateauAdviceDismissed = true;
    saveState();
    renderMainApp();
  });

  document.getElementById('applyPlateauStepsBtn').addEventListener('click', () => {
    state.targetSteps = Number(state.targetSteps) + 2000;
    state.plateauAdviceDismissed = true;
    saveState();
    renderMainApp();
  });

  function getSavedGroqKey() {
    try {
      return (localStorage.getItem(GROQ_API_KEY_STORAGE) || '').trim();
    } catch {
      return '';
    }
  }

  function setSavedGroqKey(key) {
    try {
      const cleaned = (key || '').trim();
      if (cleaned) localStorage.setItem(GROQ_API_KEY_STORAGE, cleaned);
      else localStorage.removeItem(GROQ_API_KEY_STORAGE);
    } catch {
      // تجاهل أخطاء التخزين
    }
  }

  function setCoachStatus(text) {
    const el = document.getElementById('coachStatusMsg');
    if (el) el.textContent = text;
  }

  function coachAnswer(topic) {
    if (topic === 'calories') {
      return {
        title: 'وش معنى السعرات؟',
        body: 'السعرات هي وحدة قياس الطاقة في الأكل والنشاط. إذا أكلت أقل من احتياجك ينزل وزنك، وإذا أكلت أكثر يزيد.',
        points: [
          `هدفك الحالي: ${state.dailyTargetCalories} سعرة يومياً.`,
          'البروتين يساعد على الشبع وحماية العضل أثناء النزول.'
        ]
      };
    }
    if (topic === 'split') {
      return {
        title: 'كم آكل وكيف أقسم يومي؟',
        body: 'وزّع سعراتك على ٢ إلى ٤ وجبات تناسب جدولك، واجعل البروتين حاضراً في أغلب الوجبات.',
        points: [
          `البروتين: ${state.protein} جم • الكارب: ${state.carbs} جم • الدهون: ${state.fats} جم.`,
          `الماء: ${state.targetWaterLiters} لتر • الخطوات: ${Number(state.targetSteps).toLocaleString('en-US')} • النوم: ${state.targetSleepHours} ساعات.`
        ]
      };
    }
    return {
      title: 'إذا ثبت وزني وش أسوي؟',
      body: 'ثبات أسبوع أو أسبوعين أمر طبيعي بسبب الماء أو دقة الحساب. لا تستعجل بتخفيض كبير.',
      points: [
        'تأكد من دقة وزن الأكل والصلصات والزيوت.',
        'زد خطواتك اليومية ١٥٠٠ إلى ٢٠٠٠ خطوة أو خفّض ١٠٠–١٥٠ سعرة كخطوة أولى.'
      ]
    };
  }

  function buildLocalCoachReply(question) {
    const q = question.trim();
    const lower = q.toLowerCase();
    const dayLog = ensureDayLog(selectedDateKey);
    const remaining = Math.max(0, state.dailyTargetCalories - dayLog.calories);

    if (lower.includes('بروتين')) {
      return {
        title: 'البروتين في خطتك',
        body: `هدفك اليومي للبروتين ${state.protein} جم. البروتين يدعم الشبع ويحافظ على الكتلة العضلية خصوصاً مع تمرين ${TRAINING_NAMES[state.training] || 'الحديد'}.`,
        points: [
          `وزنك الحالي ${state.currentWeight} كجم وهدفك العام ${GOAL_NAMES[state.goal] || 'خسارة دهون'}.`,
          'قسّم البروتين على وجباتك الرئيسية بدل تجميعه في وجبة واحدة.'
        ]
      };
    }

    if (lower.includes('كارب') || lower.includes('رز') || lower.includes('خبز') || lower.includes('مكرون')) {
      return {
        title: 'الكارب والطاقة',
        body: `الكارب المستهدف في خطتك ${state.carbs} جم يومياً. هو مصدر طاقة سريع للتمرين والنشاط اليومي، ولا يلغي نزول الوزن طالما مجموع سعراتك ضمن الهدف.`,
        points: [
          `سعراتك اليومية: ${state.dailyTargetCalories} سعرة، والمتبقي اليوم: ${remaining} سعرة.`,
          'احسب كمية الرز أو الخبز أو المكرونة بدقة لأنها ترفع السعرات بسرعة.'
        ]
      };
    }

    if (lower.includes('دهون') || lower.includes('زيت') || lower.includes('سمن')) {
      return {
        title: 'الدهون الصحية والزيوت',
        body: `الدهون المستهدفة ${state.fats} جم يومياً لدعم الهرمونات والامتصاص. كل ١ جم دهون يساوي ٩ سعرات، لذا نقطة زيت واحدة تفرق.`,
        points: [
          'انتبه للزيوت والصلصات المضافة أثناء الطبخ أو الجاهزة.',
          `بقية سعراتك موزعة على البروتين (${state.protein} جم) والكارب (${state.carbs} جم).`
        ]
      };
    }

    if (lower.includes('ماء') || lower.includes('مويه') || lower.includes('عطش')) {
      return {
        title: 'احتياج الماء اليومي',
        body: `الماء المستهدف لك ${state.targetWaterLiters} لتر يومياً، والمسجل لليوم المحدّد ${dayLog.waterLiters} لتر.`,
        points: [
          'توزيع شرب الماء على مدار اليوم أفضل من شرب كمية كبيرة دفعة واحدة.',
          'الترطيب الجيد يقلل الإحساس بالجوع الكاذب ويدعم الأداء.'
        ]
      };
    }

    if (lower.includes('خطو') || lower.includes('مشي') || lower.includes('خطوات')) {
      return {
        title: 'هدف الخطوات اليومية',
        body: `الخطوات المستهدفة ${Number(state.targetSteps).toLocaleString('en-US')} خطوة، والمسجل حالياً ${dayLog.steps.toLocaleString('en-US')} خطوة.`,
        points: [
          'المشي اليومي يرفع الصرف الطاقي بدون إجهاد إضافي على المفاصل.',
          'إضافة ١٥٠٠ إلى ٢٠٠٠ خطوة يومياً خيار عملي عند بطء النزول.'
        ]
      };
    }

    if (lower.includes('نوم') || lower.includes('سهر') || lower.includes('أنام')) {
      return {
        title: 'النوم والاستشفاء',
        body: `النوم المستهدف ${state.targetSleepHours} ساعات يومياً. قلة النوم تزيد الجوع وتضعف الاستشفاء العضلي وتجعل الالتزام أصعب.`,
        points: [
          'حاول تثبيت وقت النوم والاستيقاظ قدر الإمكان.',
          'الاستشفاء الجيد يحسن أداءك في التمرين ويضبط الشهية.'
        ]
      };
    }

    if (lower.includes('حديد') || lower.includes('تمرين') || lower.includes('نادي') || lower.includes('كارديو')) {
      return {
        title: `نظام التدريب (${TRAINING_NAMES[state.training] || 'حديد'})`,
        body: `خطتك الحالية مبنية على (${GOAL_NAMES[state.goal] || 'خسارة دهون'}) مع تدريب (${TRAINING_NAMES[state.training] || 'حديد'}).`,
        points: [
          'التدرج في الأداء أو الجهد مع الالتزام بالسعرات أهم من التغيير المستمر للبرنامج.',
          `المتبقي لك من سعرات اليوم: ${remaining} سعرة.`
        ]
      };
    }

    if (lower.includes('ثبات') || lower.includes('ثبت') || lower.includes('ما ينزل') || lower.includes('واقف')) {
      return coachAnswer('plateau');
    }

    if (lower.includes('سعر') || lower.includes('سعرات') || lower.includes('كم آكل') || lower.includes('متبقي')) {
      return {
        title: 'السعرات والمتبقي اليوم',
        body: `هدفك اليومي ${state.dailyTargetCalories} سعرة، استهلكت منها ${dayLog.calories} سعرة والمتبقي ${remaining} سعرة.`,
        points: [
          `الماكروز: بروتين ${state.protein} جم • كارب ${state.carbs} جم • دهون ${state.fats} جم.`,
          'العبرة بالمعدل الأسبوعي والالتزام المستمر وليس بيوم واحد فقط.'
        ]
      };
    }

    return {
      title: 'مدرب وزنة',
      body: 'اكتب سؤالك بوضوح عن السعرات، البروتين، الوجبات، الخطوات، الماء، أو الثبات حتى أعطيك إجابة دقيقة تناسب خطتك.',
      points: [
        `هدفك اليومي: ${state.dailyTargetCalories} سعرة • المتبقي اليوم: ${remaining} سعرة • البروتين: ${state.protein} جم.`
      ]
    };
  }

  function formatReplyAsText(reply) {
    const lines = [];
    if (reply.title) lines.push(reply.title);
    if (reply.body) lines.push(reply.body);
    if (Array.isArray(reply.points) && reply.points.length > 0) {
      reply.points.forEach((pt) => lines.push(`• ${pt}`));
    }
    return lines.join('\n\n');
  }

  const TOP_THREE_QUESTIONS = [
    { id: 'calories', label: 'وش معنى السعرات؟' },
    { id: 'split', label: 'كم آكل وكيف أقسم يومي؟' },
    { id: 'plateau', label: 'إذا ثبت وزني وش أسوي؟' }
  ];

  let activeSessionHistory = [];
  let hasStartedSession = false;

  const coachWelcomePrompt = document.getElementById('coachWelcomePrompt');
  const topThreeQuestionsEl = document.getElementById('topThreeQuestions');
  const coachChatThreadEl = document.getElementById('coachChatThread');

  function renderTopThreeQuestions() {
    if (!topThreeQuestionsEl) return;
    topThreeQuestionsEl.replaceChildren();

    TOP_THREE_QUESTIONS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'coach-top-q-btn';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        submitCoachPrompt(item.label, item.id);
      });
      topThreeQuestionsEl.appendChild(btn);
    });
  }

  function renderSessionThread() {
    if (!coachChatThreadEl) return;
    coachChatThreadEl.replaceChildren();

    activeSessionHistory.forEach((msg) => {
      const bubble = document.createElement('div');
      bubble.className = `coach-bubble ${msg.role === 'user' ? 'user' : 'bot'}`;
      bubble.textContent = msg.text;
      coachChatThreadEl.appendChild(bubble);
    });

    const bodyEl = document.getElementById('coachChatBody');
    if (bodyEl) {
      bodyEl.scrollTop = bodyEl.scrollHeight;
    }
  }

  function startFreshCoachSession() {
    activeSessionHistory = [];
    hasStartedSession = false;
    renderTopThreeQuestions();
    renderSessionThread();
    if (coachWelcomePrompt) coachWelcomePrompt.classList.remove('hidden');
    if (coachChatThreadEl) coachChatThreadEl.classList.add('hidden');
  }

  function hidePromptsAndShowThread() {
    hasStartedSession = true;
    if (coachWelcomePrompt) coachWelcomePrompt.classList.add('hidden');
    if (coachChatThreadEl) coachChatThreadEl.classList.remove('hidden');
  }

  function pushSessionMessage(role, text) {
    activeSessionHistory.push({ role, text });
    renderSessionThread();
  }

  async function resolveCoachReply(questionText, presetId) {
    const dayLog = ensureDayLog(selectedDateKey);
    const remaining = Math.max(0, state.dailyTargetCalories - dayLog.calories);

    const systemPrompt = [
      'أنت مدرب لياقة وتغذية ذكي ومعتمد داخل تطبيق "وزنة" (مبدأ التطبيق: غير صحي بس تنحف — الأهم الالتزام بالسعرات والبروتين والاستمرارية بدون حرمان مفرط).',
      'تحدث بالعربية بأسلوب مباشر وعملي وواضح، مع أرقام دقيقة ونقاط مختصرة مفيدة دون إطالة أو فلسفة زائدة، ولا تذكر أي تفاصيل تقنية عن البرمجة أو واجهات API.',
      'إذا كتب المستخدم كلاماً غير واضح أو عشوائياً، اطلب منه بلطف وبشكل مباشر توضيح سؤاله عن التغذية أو السعرات أو التمرين.',
      `بيانات المستخدم الحالية: الاسم=${state.userName || 'المتدرب'}، الهدف=${GOAL_NAMES[state.goal] || state.goal}، نوع التدريب=${TRAINING_NAMES[state.training] || state.training}، الوزن الحالي=${state.currentWeight} كجم، الوزن المستهدف=${state.targetWeight} كجم، السعرات اليومية المستهدفة=${state.dailyTargetCalories} سعرة، المستهلك اليوم=${dayLog.calories} سعرة، المتبقي اليوم=${remaining} سعرة، البروتين=${state.protein} جم، الكارب=${state.carbs} جم، الدهون=${state.fats} جم، الخطوات المسجلة/المطلوبة=${dayLog.steps}/${state.targetSteps}، الماء المسجل/المطلوب=${dayLog.waterLiters}/${state.targetWaterLiters} لتر.`
    ].join('\n');

    const messages = [{ role: 'system', content: systemPrompt }];
    activeSessionHistory.slice(-8).forEach((m) => {
      messages.push({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.text
      });
    });

    if (messages[messages.length - 1]?.content !== questionText) {
      messages.push({ role: 'user', content: questionText });
    }

    if (hasCloudConfig()) {
      try {
        const edgeRes = await fetch(COACH_FUNCTION_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          },
          body: JSON.stringify({
            model: GROQ_MODEL,
            messages,
            temperature: 0.6,
            max_tokens: 700
          })
        });

        const edgeData = await edgeRes.json();
        if (!edgeRes.ok) {
          throw new Error(edgeData?.error || `coach-chat (${edgeRes.status})`);
        }

        const text = edgeData?.choices?.[0]?.message?.content?.trim();
        if (!text) {
          throw new Error('لم يرد المدرب بنص واضح.');
        }

        return {
          reply: {
            title: '',
            body: text,
            points: []
          },
          usedAi: true
        };
      } catch (edgeErr) {
        const localKey = getSavedGroqKey();
        if (!localKey) {
          throw edgeErr;
        }
      }
    }

    const apiKey = getSavedGroqKey();
    if (!apiKey) {
      if (presetId) {
        return { reply: coachAnswer(presetId), usedAi: false };
      }
      return { reply: buildLocalCoachReply(questionText), usedAi: false };
    }

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages,
        temperature: 0.6,
        max_tokens: 700
      })
    });

    if (!response.ok) {
      let apiErrMsg = '';
      try {
        const errJson = await response.json();
        apiErrMsg = errJson?.error?.message || '';
      } catch {
        // تجاهل خطأ قراءة JSON
      }
      throw new Error(apiErrMsg ? `Groq (${response.status}): ${apiErrMsg}` : `Groq (${response.status})`);
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('لم يرد المدرب بنص واضح.');
    }

    return {
      reply: {
        title: '',
        body: text,
        points: []
      },
      usedAi: true
    };
  }

  async function submitCoachPrompt(questionText, presetId = null) {
    const cleaned = String(questionText || '').trim();
    if (!cleaned) {
      setCoachStatus('اكتب سؤالك أولاً قبل الإرسال.');
      return;
    }

    hidePromptsAndShowThread();
    pushSessionMessage('user', cleaned);

    const inputEl = document.getElementById('coachCustomInput');
    const submitBtn = document.getElementById('askCustomCoachBtn');
    if (inputEl) inputEl.value = '';
    if (submitBtn) submitBtn.disabled = true;

    setCoachStatus('جاري تحليل سؤالك وفق خطتك...');

    try {
      const result = await resolveCoachReply(cleaned, presetId);
      pushSessionMessage('bot', formatReplyAsText(result.reply));
      setCoachStatus(result.usedAi ? 'متصل • إجابات مخصصة لخطتك' : 'جاهز لمساعدتك');
    } catch (err) {
      const reason = err?.message || 'تعذر الاتصال بالخادم';
      setCoachStatus(`تنبيه: ${reason}`);
      pushSessionMessage('bot', `تعذر إتمام الطلب المباشر الآن (${reason}). تأكد من إعداد GROQ_API_KEY في Supabase أو اتصال الإنترنت.`);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (inputEl && hasStartedSession) inputEl.focus();
    }
  }

  function openCoachModal() {
    const modal = document.getElementById('coachModal');
    const keyInput = document.getElementById('groqApiKeyInput');
    if (keyInput) {
      keyInput.value = getSavedGroqKey();
    }
    setCoachStatus(hasCloudConfig() || getSavedGroqKey() ? 'متصل • إجابات مخصصة لخطتك' : 'جاهز لمساعدتك');

    startFreshCoachSession();
    modal.classList.remove('hidden');
  }

  function closeCoachModal() {
    document.getElementById('coachModal').classList.add('hidden');
  }

  const floatingCoachFab = document.getElementById('floatingCoachFab');
  if (floatingCoachFab) {
    floatingCoachFab.addEventListener('click', openCoachModal);
  }

  const coachChatForm = document.getElementById('coachChatForm');
  const coachCustomInput = document.getElementById('coachCustomInput');

  if (coachChatForm && coachCustomInput) {
    coachChatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const q = coachCustomInput.value;
      coachCustomInput.value = '';
      submitCoachPrompt(q, null);
    });
  }

  const saveGroqKeyBtn = document.getElementById('saveGroqKeyBtn');
  const clearGroqKeyBtn = document.getElementById('clearGroqKeyBtn');
  const groqApiKeyInput = document.getElementById('groqApiKeyInput');

  if (saveGroqKeyBtn && groqApiKeyInput) {
    saveGroqKeyBtn.addEventListener('click', () => {
      const val = groqApiKeyInput.value.trim();
      setSavedGroqKey(val);
      setCoachStatus(
        val
          ? 'تم حفظ مفتاح Groq على جهازك بنجاح.'
          : 'لم يتم إدخال مفتاح.'
      );
    });
  }

  if (clearGroqKeyBtn && groqApiKeyInput) {
    clearGroqKeyBtn.addEventListener('click', () => {
      groqApiKeyInput.value = '';
      setSavedGroqKey('');
      setCoachStatus('تم حذف المفتاح من هذا الجهاز.');
    });
  }

  document.getElementById('closeCoachModalBtn').addEventListener('click', closeCoachModal);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCoachModal();
  });

  syncStep1InputsFromState();
  setTimeout(async () => {
    if (activePhone && !state.isConfigured) {
      await hydratePhoneFromCloudIfExists(activePhone);
    }

    splashScreen.classList.add('hidden');
    if (activePhone && state.isConfigured) {
      showMainApp();
      void hydratePhoneFromCloudIfExists(activePhone).then((updated) => {
        if (updated) renderMainApp();
      });
    } else {
      showFlowStep(1);
    }
  }, 900);
})();