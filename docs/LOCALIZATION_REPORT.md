# NammaPete — English & Kannada Localization Verification

Verified in `scripts/test-phase9b-stageb.ts` (`[13a]`, `[13b]`), `scripts/test-nammapete-branding.ts`, and `scripts/test-browser-roles.ts` (`[12]`):
- 100% dictionary key parity between `en` and `kn` (`TRANSLATIONS`).
- Persistent user language preference (`wb_lang` + `/api/auth/language`).
- Dynamic `<html lang="kn">` update and `Noto Sans Kannada` font rendering without horizontal overflow.
