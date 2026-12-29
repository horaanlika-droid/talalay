// Mini-game registry. To add a challenge: create a MiniGameDef and append it here.
import type { MiniGameDef } from "../core/types";
import { glassPanic, perfectPour, shakeIt, citrusEscape, iceAge } from "./games1";
import { bottleFlip, foamEmergency, garnishMaster, glassTower, wrongOrder } from "./games2";
import { theOlive, lemonSurgery, lastCall, theSpin } from "./games3";
import { barChaos, slideIt, stirCrazy, rightGlass } from "./games4";
import { ratioRush, methodMayhem, serviceDecision } from "./games5";

export const ALL_GAMES: MiniGameDef[] = [
  glassPanic, perfectPour, shakeIt, citrusEscape, iceAge, bottleFlip, foamEmergency, garnishMaster, glassTower,
  wrongOrder, theOlive, lemonSurgery, lastCall, theSpin, barChaos, slideIt, stirCrazy, rightGlass,
  ratioRush, methodMayhem, serviceDecision,
];
