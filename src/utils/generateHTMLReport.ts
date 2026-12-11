import { FullAuctionState } from '../types';
import { generateStandaloneAuctionHTML } from '../../server/htmlGenerator';

/**
 * Reuse the single standalone HTML generator across both client and server
 * so report templates stay consistent without duplicating markup.
 */
export function generateClientStandaloneHTML(state: FullAuctionState): string {
  return generateStandaloneAuctionHTML(state as any);
}
