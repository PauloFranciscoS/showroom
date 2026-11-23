import { COURT_TOKEN_KEY, DISPLAY_TOKEN_KEY } from './config.js';
import { tokenKeyForMode } from './mode.js';
import { app } from './state.js';

/**
 * Guarda o token no modo indicado e remove o do outro modo.
 * @param {string} token
 * @param {boolean} displayMode
 */
export function persistToken(token, displayMode) {
  const key = tokenKeyForMode(displayMode);
  const other = tokenKeyForMode(!displayMode);
  localStorage.setItem(key, token);
  localStorage.removeItem(other);
  app.deviceToken = token;
}

/** @returns {string[]} tokens guardados (divulgação primeiro), sem duplicados. */
export function storedTokens() {
  return [
    ...new Set(
      [localStorage.getItem(DISPLAY_TOKEN_KEY), localStorage.getItem(COURT_TOKEN_KEY)].filter(
        Boolean,
      ),
    ),
  ];
}

/** Remove ambos os tokens do localStorage. */
export function clearStoredTokens() {
  localStorage.removeItem(DISPLAY_TOKEN_KEY);
  localStorage.removeItem(COURT_TOKEN_KEY);
}
