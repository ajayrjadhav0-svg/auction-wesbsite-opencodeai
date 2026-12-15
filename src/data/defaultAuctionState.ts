import { FullAuctionState } from "../types";

export const DEFAULT_AUCTION_STATE: FullAuctionState = {
  "settings": {
    "tournamentName": "",
    "maxSquadSize": 15,
    "maxAuctionPlayers": 15,
    "iconPlayersCount": 0,
    "iconCostPerPlayer": 0,
    "startingPoints": 100000,
    "auctionBudget": 100000,
    "freePoints": 0,
    "extraPointsAllowed": true,
    "extraPointsPenaltyRate": 0.5,
    "minBidIncrement": 500,
    "defaultReservePrice": 500,
    "tournamentLogo": ""
  },
  "teams": [],
  "players": [],
  "transactions": [],
  "bidding": {
    "currentPlayerId": 0,
    "currentBid": 500,
    "selectedTeamId": null,
    "isActive": false,
    "bidHistory": []
  },
  "summary": {
    "totalPlayers": 0,
    "playersSold": 0,
    "playersAvailable": 0,
    "playersUnsold": 0,
    "totalAuctionPointsSpent": 0,
    "totalCommitteeCash": 0,
    "auctionProgressPct": 0,
    "completedTeamsCount": 0
  }
};
