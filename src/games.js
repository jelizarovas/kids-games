import catalog from './game-catalog.json';

export const GAMES = catalog.map(game => ({ ...game, thumbnail: import.meta.env.BASE_URL + game.thumbnail }));

const EMBEDDABLE_ORIGINS = new Set(['http://localhost', 'http://localhost:3000', 'http://localhost:8080']);

export function canEmbedPbsGames() {
  return typeof window !== 'undefined' && EMBEDDABLE_ORIGINS.has(window.location.origin);
}
