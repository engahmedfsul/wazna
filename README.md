# Wazna (وَزنة) — Smart Daily Nutrition & Weight Progress Web App

A mobile-first, Arabic (RTL) web application designed to calculate daily caloric needs, distribute macronutrients based on training style, and track daily hydration, steps, sleep, and weight milestones.

## Key Features
- **3-Step Guided Onboarding:** Collects user metrics (name, weight, age, height, gender, activity level), calculates BMR/TDEE using the **Mifflin-St Jeor** equation, and sets target weight timelines.
- **Dynamic Macro Distribution:** Adjusts protein, carbohydrate, and fat ratios automatically based on selected training style (Resistance Training, Cardio, or Nutrition Only).
- **Manual Daily Trackers:** Custom modal inputs for logging daily water intake (in liters), step count, and sleep hours against personalized targets.
- **Smart Plateau Detection:** Keeps calorie targets stable during healthy weight loss/gain and triggers adaptive adjustment options (calorie reduction or step increase) only when weight plateaus.
- **Client-Side Persistence:** Saves user plans, meal logs, and weight history automatically via `localStorage`.
- **Custom Design System:** Built using CSS custom properties (Design Tokens) with `IBM Plex Sans Arabic` typography and high-contrast accessible color pairings.

## Tech Stack
- **HTML5:** Semantic structure with full Right-to-Left (`dir="rtl"`) support.
- **CSS3:** CSS Variables (`:root`), Flexbox, CSS Grid, and responsive mobile-first layout.
- **JavaScript (ES6+):** DOM manipulation, state management, input validation, and `localStorage` persistence without external frameworks.