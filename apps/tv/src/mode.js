import { COURT_TOKEN_KEY, DISPLAY_TOKEN_KEY } from './config.js';

/** @returns {boolean} true se a URL tem `?mode=display`. */
export function urlHasDisplayMode() {
  return new URLSearchParams(location.search).get('mode') === 'display';
}

/** @returns {boolean} true se a TV está em modo divulgação (lobby). */
export function isDisplayMode() {
  return urlHasDisplayMode();
}

/**
 * @param {boolean} displayMode
 * @returns {string} chave de localStorage do token para o modo.
 */
export function tokenKeyForMode(displayMode) {
  return displayMode ? DISPLAY_TOKEN_KEY : COURT_TOKEN_KEY;
}

/** @returns {string} chave de localStorage do token para o modo atual. */
export function tokenKey() {
  return tokenKeyForMode(isDisplayMode());
}

/** @returns {string} URL atual em modo divulgação. */
export function displayPageUrl() {
  const u = new URL(location.href);
  u.searchParams.set('mode', 'display');
  return u.toString();
}

/** @returns {string} URL atual em modo quadra. */
export function courtPageUrl() {
  const u = new URL(location.href);
  u.searchParams.delete('mode');
  return u.toString();
}

/** Se só existe token de um tipo, abre a URL correta sem pedir ?mode=display manualmente. */
export function redirectToStoredTokenMode() {
  const hasDisplay = Boolean(localStorage.getItem(DISPLAY_TOKEN_KEY));
  const hasCourt = Boolean(localStorage.getItem(COURT_TOKEN_KEY));
  if (urlHasDisplayMode() && hasCourt && !hasDisplay) {
    location.replace(courtPageUrl());
    return;
  }
  if (!urlHasDisplayMode() && hasDisplay && !hasCourt) {
    location.replace(displayPageUrl());
  }
}

/**
 * Navega para o modo pedido, se ainda não estiver nele.
 * @param {boolean} displayMode
 * @returns {boolean} true se houve redirecionamento.
 */
export function goToMode(displayMode) {
  const target = displayMode ? displayPageUrl() : courtPageUrl();
  if (isDisplayMode() === displayMode) return false;
  location.replace(target);
  return true;
}
