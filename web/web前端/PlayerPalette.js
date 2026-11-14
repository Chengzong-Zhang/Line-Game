import { GEOMETRIC_SURFACE_PALETTE } from "./PresentationTokens.js?v=20261114-geometric-space-r1";
import { PLAYER_ORDER } from "./GameEngine.js?v=20261029-unified-r1";

const accents = ["blue", "red", "purple", "green", "orange", "cyan", "pink", "brown", "lime", "navy", "gold", "teal", "magenta", "slate", "coral"];
const chinese = ["蓝方", "红方", "紫方", "绿方", "橙方", "青方", "粉方", "棕方", "黄绿方", "藏蓝方", "金方", "蓝绿方", "品红方", "灰方", "珊瑚方"];
const english = ["Blue", "Red", "Purple", "Green", "Orange", "Cyan", "Pink", "Brown", "Lime", "Navy", "Gold", "Teal", "Magenta", "Slate", "Coral"];

export const PLAYER_PALETTE = Object.freeze(Object.fromEntries(PLAYER_ORDER.map((player, index) => [player,
  Object.freeze({ player, accent: accents[index], color: GEOMETRIC_SURFACE_PALETTE[player].node, chinese: chinese[index], english: english[index], number: index + 1 }),
])));

export function playerLabel(player, language = "zh") {
  return PLAYER_PALETTE[player]?.[language === "en" ? "english" : "chinese"] ?? player;
}
