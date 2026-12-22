# WayBasket — English & Kannada Localization (Phase 9 Stage B)

WayBasket supports **English (`en`)** and **Kannada (`kn`)** across all four role interfaces (`CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell`).

## Architecture
- **Centralized Dictionary:** `lib/i18n/dictionary.ts` holds `TRANSLATIONS.en` and `TRANSLATIONS.kn` with 100% key parity across navigation, checkout, delivery tiers, custody PIN prompts, onboarding status, notifications, validation messages, and legal draft notices.
- **Persistence:** `context/LanguageContext.tsx` saves selection to `localStorage` (`wb_lang`), updates `<html lang="en|kn">`, and syncs authenticated user preferences via `GET / PUT /api/auth/language` (`User.preferredLanguage`).
- **Original Content Preserved:** Shop names, product names, and user-entered descriptions are never auto-translated.
- **Legal Review Note:** Translated legal notices explicitly retain the draft disclaimer requiring professional legal review prior to public launch.

## UI Component
- `components/i18n/LanguageSwitcher.tsx` — Compact persistent `EN / ಕನ್ನಡ` toggle present in all four role shells.
