import { localPlayerChoices, MULTIPLAYER_ULTIMATE_AVAILABLE, usesGenericBoardAI, normalizeLocalPlayers } from "./LocalAIModes.js?v=20261029-topology-round5";
import { RESEARCH_FAMILIES, TRANSFER_SEEDS } from "./ResearchAIOptions.js?v=20261020-three1";

export default {
  name: "LocalPlayerSetup",
  emits: ["update-player", "update:start-player", "swap", "start", "open-topology-guide"],
  props: {
    texts: { type: Object, required: true },
    language: { type: String, default: "zh" },
    players: { type: Object, required: true },
    playerCount: { type: Number, required: true },
    boardShape: { type: String, required: true },
    startPlayer: { type: String, required: true },
    initialPositions: { type: Object, default: null },
    locked: { type: Boolean, default: false },
    pending: { type: Boolean, default: true },
    started: { type: Boolean, default: false },
  },
  setup(props) {
    return {
      genericAI: globalThis.Vue.computed(() => usesGenericBoardAI(props.playerCount, props.boardShape)),
      choices: globalThis.Vue.computed(() => localPlayerChoices(props.playerCount, props.boardShape)),
      choiceAvailable: (choice) => choice !== "ai-ultimate" || MULTIPLAYER_ULTIMATE_AVAILABLE,
      choicesForSide: (choice) => {
        const choices = localPlayerChoices(props.playerCount, props.boardShape);
        return choices.includes(choice) ? choices : [...choices, choice];
      },
      families: RESEARCH_FAMILIES,
      versions: TRANSFER_SEEDS.map(String),
      sides: globalThis.Vue.computed(() => {
        const players = normalizeLocalPlayers(props.players, props.playerCount, props.boardShape);
        return [
          { color: "BLACK", accent: "blue", name: props.texts.localBluePlayer, ...players.BLACK },
          { color: "WHITE", accent: "red", name: props.texts.localRedPlayer, ...players.WHITE },
          { color: "PURPLE", accent: "purple", name: props.texts.localPurplePlayer, ...players.PURPLE },
          { color: "GREEN", accent: "green", name: props.texts.localGreenPlayer, ...players.GREEN },
          { color: "ORANGE", accent: "orange", name: props.texts.localOrangePlayer, ...players.ORANGE },
          { color: "CYAN", accent: "cyan", name: props.texts.localCyanPlayer, ...players.CYAN },
        ].slice(0, props.playerCount).map((side, index) => ({
          ...side, vertex: props.playerCount === 2 ? [1, 4][index] : props.playerCount === 3 ? [1, 3, 5][index] : props.playerCount === 4 ? [1, 2, 4, 5][index] : index + 1,
          midpoint: index - 2,
        }));
      }),
      choiceLabel: (choice) => ({
        human: props.texts.localHuman, minimax: "Minimax", greedy: props.texts.localGenericAI,
        "topology-generic": props.texts.localTopologyGenericAI ?? props.texts.localGenericAI,
        "three-player": props.texts.localThreeAI,
        "hex-player": props.texts.localHexAI,
        "ai-easy": props.texts.localEasyAI, "ai-medium": props.texts.localMediumAI,
        "ai-hard": props.texts.localHardAI, "ai-ultimate": props.texts.localUltimateAI,
        "padded-cnn": "Padded-CNN + PUCT", "grid-gnn": "Grid-GNN + PUCT", "topology-gnn": "Topology-GNN + PUCT",
      }[choice] ?? choice.toUpperCase()),
      difficultyLabel: (depth) => ({ 2: props.texts.aiDifficultyEasy, 3: props.texts.aiDifficultyMedium, 4: props.texts.aiDifficultyHard }[depth]),
      formatStartingPosition: (position) => {
        // A topology board uses a canonical vertex ID (for example `cv:12`),
        // rather than a pair of chart coordinates.  Do not index that string
        // as if it were `[x, y]`: both the label and the identity must remain
        // faithful to the quotient board the player is about to enter.
        if (typeof position === "string") return position;
        if (Array.isArray(position) && position.every((item) => typeof item === "string")) return position.join(", ");
        if (Array.isArray(position) && position.length === 2
          && position.every(Number.isInteger)) {
          return `(${position[0] + 1}, ${position[1] + 1})`;
        }
        return "";
      },
    };
  },
  template: `
    <div class="local-match-setup">
      <div class="local-player-grid" :class="{ 'has-three-players': playerCount === 3, 'has-hex-players': playerCount >= 4 }">
        <section v-for="side in sides" :key="side.color" class="local-player-card" :class="'is-' + side.accent" :aria-labelledby="'local-player-heading-' + side.color">
          <div class="local-player-heading">
            <h3 :id="'local-player-heading-' + side.color">{{ side.name }}</h3>
            <span v-if="startPlayer === side.color || playerCount === 2" class="local-turn-badge">{{ startPlayer === side.color ? texts.localFirst : texts.localSecond }}</span>
          </div>
          <p v-if="initialPositions?.[side.color]" class="help-copy local-seat-label">{{ texts.startingPointLabel }} {{ formatStartingPosition(initialPositions[side.color]) }}</p>
          <p v-else-if="boardShape === 'hexagon'" class="help-copy local-seat-label">{{ texts.hexVertex(side.vertex) }}</p>
          <p v-else-if="side.midpoint > 0" class="help-copy local-seat-label">{{ texts.triangleMidpoint(side.midpoint) }}</p>
          <label class="field-label" :for="'local-player-' + side.color">{{ texts.localController }}</label>
          <select :id="'local-player-' + side.color" class="input-field local-player-select" :value="side.choice" :disabled="locked" :title="side.choice === 'human' ? texts.localHumanDescription : texts.aiModelDescriptions[side.choice]" @change="$emit('update-player', { color: side.color, patch: { choice: $event.target.value } })">
            <option v-for="choice in choicesForSide(side.choice)" :key="choice" :value="choice" :disabled="!choiceAvailable(choice)">{{ choiceLabel(choice) }}{{ choiceAvailable(choice) ? '' : ' · ' + texts.localAIUnavailable }}</option>
          </select>
          <div v-if="side.choice === 'minimax'" class="local-player-difficulty">
            <label class="field-label" :id="'local-depth-label-' + side.color">{{ texts.aiDifficulty }}</label>
            <div class="board-choice-grid board-choice-grid-3col" role="group" :aria-labelledby="'local-depth-label-' + side.color">
              <button v-for="depth in [2, 3, 4]" :key="depth" type="button" class="board-choice-option board-choice-size" :class="{ 'is-active': side.depth === depth }" :aria-pressed="side.depth === depth" :disabled="locked" @click="$emit('update-player', { color: side.color, patch: { depth } })">{{ difficultyLabel(depth) }}</button>
            </div>
          </div>
          <template v-if="families.includes(side.choice)">
            <p class="help-copy">{{ texts.localResearchNote }}</p>
            <details class="local-player-advanced">
              <summary>{{ texts.localAdvanced }}</summary>
              <label class="field-label" :for="'local-version-' + side.color">{{ texts.aiModelSeed }}</label>
              <select :id="'local-version-' + side.color" class="input-field" :value="side.version" :disabled="locked" @change="$emit('update-player', { color: side.color, patch: { version: $event.target.value } })">
                <option v-for="version in versions" :key="version" :value="version">{{ version }}</option>
                <option value="legacy">{{ texts.localLegacyModel }}</option>
              </select>
            </details>
          </template>
        </section>
      </div>
      <div v-if="boardShape === 'custom'" class="topology-ai-scope">
        <p class="help-copy">{{ language === 'zh' ? '练习模式 · 棋力未评测' : 'Practice mode · Strength untested' }}</p>
        <button type="button" class="text-button" @click="$emit('open-topology-guide')">{{ language === 'zh' ? 'AI 榜与适用范围' : 'AI ladder and eligibility' }}</button>
      </div>
      <p v-else-if="genericAI" class="help-copy">{{ playerCount >= 3 ? texts.localMultiplayerGenericNote : texts.localGenericNote }}</p>
      <p v-else-if="playerCount === 3" class="help-copy">{{ texts.localThreeHuman }}</p>
      <p v-else-if="playerCount >= 4" class="help-copy">{{ texts.localHexHuman }}</p>
      <div class="local-match-toolbar">
        <div class="local-starter-field">
          <label for="local-start-player" class="field-label">{{ texts.starterLabel }}</label>
          <select id="local-start-player" class="input-field" :value="startPlayer" :disabled="locked" @change="$emit('update:start-player', $event.target.value)">
            <option v-for="side in sides" :key="side.color" :value="side.color">{{ side.name }}</option>
          </select>
        </div>
        <slot name="contribution" />
      </div>
      <button v-if="boardShape === 'custom'" type="button" class="action-button action-button-primary local-topology-start"
        :disabled="locked" @click="$emit('start')">{{ started ? texts.localStartNew : texts.localStart }}</button>
    </div>
  `,
};
