import { tokenKey } from './mode.js';

/**
 * @typedef {Object} ControlSide
 * @property {boolean} [claimed]
 * @property {string} [displayName]
 * @property {string} [url] URL codificada no QR do controle.
 * @property {string} [color]
 */

/**
 * @typedef {Object} Controls
 * @property {ControlSide} [A]
 * @property {ControlSide} [B]
 */

/**
 * @typedef {Object} ResetPending
 * @property {boolean} [sideA]
 * @property {boolean} [sideB]
 * @property {string} [expiresAt]
 */

/**
 * @typedef {Object} MediaItem
 * @property {string} [kind] 'media' | 'url' | 'youtube'
 * @property {string} [url]
 * @property {string} [embedUrl]
 * @property {string} [mimeType]
 * @property {number} [durationSec]
 */

/**
 * @typedef {Object} SideScore
 * @property {string} pointLabel
 * @property {number} [games]
 * @property {number} [sets]
 * @property {boolean} [advantage]
 */

/**
 * @typedef {Object} Match
 * @property {string} sideALabel
 * @property {string} sideBLabel
 * @property {string} [sideAColor]
 * @property {string} [sideBColor]
 * @property {{sideA: SideScore, sideB: SideScore}} score
 */

/**
 * @typedef {Object} CourtSession
 * @property {string} [id]
 * @property {'active'|'paused'|'ended'|string} status
 * @property {string} [endsAt]
 * @property {number} [pausedRemainingMs]
 */

/**
 * @typedef {Object} Snapshot Estado da quadra enviado pela API/socket.
 * @property {string} [courtName]
 * @property {'broadcast'|string} [presentationMode]
 * @property {Object} [layout]
 * @property {Match|null} [match]
 * @property {{name?: string}} [gameType]
 * @property {Controls} [controls]
 * @property {Array<{text?: string, active?: boolean}>} [ticker]
 * @property {CourtSession|null} [session]
 * @property {{customerName?: string}} [sessionBooking]
 * @property {{customerName?: string}} [nextBooking]
 * @property {ResetPending|null} [resetPending]
 * @property {string} [mediaUrl]
 * @property {MediaItem[]} [mediaPlaylist]
 */

/**
 * @typedef {Object} LobbyState Estado de uma TV de divulgação.
 * @property {string} [name]
 * @property {string} [message]
 * @property {MediaItem[]} [playlist]
 */

/**
 * Estado mutável partilhado entre módulos.
 * @type {{
 *   socket: import('socket.io-client').Socket | null,
 *   deviceToken: string | null,
 *   snapshot: Snapshot | null,
 * }}
 */
export const app = {
  socket: null,
  deviceToken: localStorage.getItem(tokenKey()),
  snapshot: null,
};
