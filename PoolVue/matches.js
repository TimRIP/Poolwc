/* Matches page (Vue 2) - Tree view + result editor */

Vue.component('tree-node', {
  props: ['node', 'open', 'query', 'selectedMatchId'],
  methods: {
    isOpen() {
      return this.open.has(this.node.matchId);
    },
    toggle() {
      const next = new Set(this.open);
      const id = this.node.matchId;
      if (next.has(id)) next.delete(id);
      else next.add(id);
      this.$emit('update:open', next);
    },
    selectNode() {
      this.$emit('select-match', this.node);
      if (this.hasChildren) this.toggle();
    },
    nodeSearchText(n) {
      const schedule = n && n.schedule ? n.schedule : {};
      return [
        n && n.matchName ? n.matchName : '',
        n && Array.isArray(n.players) ? n.players.join(' ') : '',
        schedule.venueName || '',
        schedule.fromTime || ''
      ].join(' ').toLowerCase();
    },
    matchesQuery() {
      const q = (this.query || '').trim().toLowerCase();
      if (!q) return true;

      if (this.nodeSearchText(this.node).includes(q)) return true;
      return this.node.children.some(ch => this.childMatchesQuery(ch, q));
    },
    childMatchesQuery(n, q) {
      if (this.nodeSearchText(n).includes(q)) return true;
      return n.children.some(c => this.childMatchesQuery(c, q));
    },
    formatScheduleTime(value) {
      if (!value) return '';
      const raw = String(value);
      const iso = raw.match(/T(\d{2}):(\d{2})/);
      if (iso) return iso[1] + ':' + iso[2];
      const plain = raw.match(/^(\d{1,2}):(\d{2})/);
      if (plain) return String(plain[1]).padStart(2, '0') + ':' + plain[2];
      return '';
    },
    formatScheduleDate(value) {
      if (!value) return '';
      const raw = String(value);
      const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return '';
      // Old schedule entries used 2000-01-01 as a time-only placeholder.
      // Do not show that legacy placeholder as a real tournament date.
      if (match[1] === '2000' && match[2] === '01' && match[3] === '01') return '';
      return match[3] + '/' + match[2] + '/' + match[1];
    },
    scheduleRange(schedule) {
      if (!schedule) return '';
      const date = this.formatScheduleDate(schedule.fromTime);
      const from = this.formatScheduleTime(schedule.fromTime);
      if (date && from) return date + ' · Starts ' + from;
      if (from) return 'Starts ' + from;
      return '';
    }
  },
  computed: {
    visible() { return this.matchesQuery(); },
    shouldHighlight() {
      const q = (this.query || '').trim().toLowerCase();
      if (!q) return false;
      return this.nodeSearchText(this.node).includes(q);
    },
    hasChildren() { return this.node.children && this.node.children.length > 0; },
    isPoolNode() {
      // A pool can occur at different depths (for example group-stage pools
      // at level 2 and semi-final pools at level 3). Identify it by
      // structure instead of by an absolute tree level: a pool is a
      // grouping node whose direct children are playable leaf matches.
      return this.hasChildren && this.node.children.every(child =>
        !child.children || child.children.length === 0
      );
    },
    isSelected() { return Number(this.selectedMatchId) === Number(this.node.matchId); }
  },
  template: `
    <div v-if="visible" class="node" :class="{highlight: shouldHighlight, selectedMatchNode: isSelected}">
      <div class="nodeHead" @click="selectNode">
        <div class="leftRow">
          <button v-if="hasChildren"
                  type="button"
                  class="treeToggleButton"
                  :aria-label="isOpen() ? 'Collapse match' : 'Expand match'"
                  @click.stop="toggle">
            <span class="chev" :class="{open: isOpen()}">▶</span>
          </button>
          <span v-else class="chev leafDot">•</span>

          <div class="titleBlock">
            <div class="nameRow">
              <div class="nodeName">{{ node.matchName || '(no name)' }}</div>
              <div class="badges">
                <span class="badge">#{{ node.matchId }}</span>
                <span class="badge soft">level {{ node.level }}</span>
              </div>
            </div>

            <div class="poolListSchedule" v-if="isPoolNode">
              <span class="poolVenueBadge" :class="{ missing: !(node.schedule && node.schedule.venueName) }">
                <i class="fa fa-map-marker"></i>
                {{ node.schedule && node.schedule.venueName ? node.schedule.venueName : 'Venue not set' }}
              </span>
              <span class="poolTimeBadge" v-if="node.schedule && scheduleRange(node.schedule)">
                <i class="fa fa-clock-o"></i> {{ scheduleRange(node.schedule) }}
              </span>
              <span class="poolTimeBadge missing" v-else>
                <i class="fa fa-clock-o"></i> Time not set
              </span>
            </div>

            <div class="badges">
              <span class="badge soft">parent {{ node.parentMatchId === null ? 'null' : node.parentMatchId }}</span>
              <span class="badge soft">{{ node.players.length }} player(s)</span>
              <span class="badge soft">{{ node.children.length }} child(ren)</span>
              <span class="badge editBadge">click to edit</span>
            </div>
          </div>
        </div>
      </div>

      <div class="nodeBody" v-show="isOpen()">
        <div class="chips">
          <span v-if="node.players.length === 0" class="chip empty">No players yet</span>
          <span v-for="(p, idx) in node.players" :key="node.matchId + '-' + idx" class="chip">{{ p }}</span>
        </div>

        <div class="children" v-if="hasChildren">
          <tree-node
            v-for="c in node.children"
            :key="c.matchId"
            :node="c"
            :open="open"
            :query="query"
            :selected-match-id="selectedMatchId"
            @update:open="$emit('update:open', $event)"
            @select-match="$emit('select-match', $event)"
          ></tree-node>
        </div>
      </div>
    </div>
  `
});

const matchesApp = new Vue({
  el: '#vuematch',
  data: {
    searchText: '',
    open: new Set(),
    rows: [],
    selectedMatchId: null,
    selectedNode: null,
    currentTournamentId: null,
    tournaments: [],
    tournamentsLoading: false,
    tournamentListError: '',
    selectedTournamentId: '',
    venues: [],
    poolSchedules: {},
    venueAdminAllowed: false,
    venueLoading: false,
    venueError: '',
    venueMessage: '',
    editAccessLoading: false,
    matchEditAllowed: false,
    isTournamentAdmin: false,
    isTournamentMatchEditor: false,
    editors: [],
    editorsLoading: false,
    editorError: '',
    editorMessage: '',
    newEditorUsername: '',
    savingEditor: false,
    drawLoading: false,
    drawStatus: null,
    drawRegistrations: [],
    drawSlots: [],
    drawAssignments: {},
    drawError: '',
    drawMessage: '',
    savingDraw: false,
    playerNamesLoading: false,
    tournamentPlayers: [],
    playerNameError: '',
    playerNameMessage: '',
    savingPlayerNameId: null,
    playerFinderQuery: '',
    playerFinderPlayers: [],
    playerFinderLoading: false,
    playerFinderError: '',
    selectedFinderPlayer: null,
    playerFinderMatches: [],
    playerFinderMatchesLoading: false,
    newVenueName: '',
    newVenueDescription: '',
    selectedVenueId: null,
    selectedScheduleDate: '',
    selectedScheduleFrom: '',
    savingVenue: false,
    matchDetails: null,
    loadingDetails: false,
    savingResult: false,
    resultError: '',
    resultMessage: '',
    lastAdvancement: null,
    poolMatrixLoading: false,
    poolMatrixError: '',
    poolMatrixMessage: '',
    poolMatrixPlayers: [],
    poolMatrixMatches: [],
    poolMatrixCells: {},
    savingPoolMatrix: false,
    manualAdvanceLoading: false,
    manualAdvanceState: null,
    manualAdvanceAssignments: {},
    manualWildcardAssignments: {},
    manualReplacementAssignments: {},
    manualReplacementSaved: {},
    manualWildcardDestinationAssignments: {},
    savingManualWildcards: false,
    manualAdvanceError: '',
    manualAdvanceMessage: '',
    savingManualAdvance: false,
    stageAdvanceLoading: false,
    stageAdvanceState: null,
    stageAdvanceAssignments: {},
    stagePoolSeatSelections: {},
    stageWildcardAssignments: {},
    stageWildcardDestinations: {},
    stageAdvanceError: '',
    stageAdvanceMessage: '',
    savingStageAdvance: false
  },

  computed: {
    nodes() {
      const map = new Map();
      for (const r of this.rows) {
        const id = r.MatchId;
        if (!map.has(id)) {
          map.set(id, {
            matchId: id,
            parentMatchId: (r.ParentMatchId === undefined ? null : r.ParentMatchId),
            matchName: r.MatchName,
            level: (typeof r.level === 'number' ? r.level : 0),
            players: [],
            children: [],
            schedule: this.poolSchedules[String(id)] || null
          });
        }

        const n = map.get(id);
        if (!n.matchName && r.MatchName) n.matchName = r.MatchName;
        if (typeof r.level === 'number') n.level = Math.min(n.level, r.level);
        if (n.parentMatchId == null && r.ParentMatchId != null) n.parentMatchId = r.ParentMatchId;
        if (r.PlayerName && !n.players.includes(r.PlayerName)) n.players.push(r.PlayerName);
      }
      return [...map.values()].sort((a, b) => a.matchId - b.matchId);
    },

    roots() {
      const map = new Map(this.nodes.map(n => [n.matchId, n]));
      for (const n of map.values()) n.children = [];

      const roots = [];
      for (const n of map.values()) {
        const pid = n.parentMatchId;
        if (pid == null || !map.has(pid)) roots.push(n);
        else map.get(pid).children.push(n);
      }

      const sortRec = (arr) => {
        arr.sort((a, b) => (a.level - b.level) || (a.matchId - b.matchId));
        for (const x of arr) sortRec(x.children);
      };
      sortRec(roots);
      return roots;
    },

    visibleCount() {
      const q = (this.searchText || '').trim().toLowerCase();
      if (!q) return this.nodes.length;

      const matchNode = (n) => {
        const schedule = n.schedule || {};
        const hay = [
          n.matchName || '',
          n.players.join(' '),
          schedule.venueName || '',
          schedule.fromTime || ''
        ].join(' ').toLowerCase();
        if (hay.includes(q)) return true;
        return n.children.some(matchNode);
      };

      let count = 0;
      const walk = (n) => {
        if (matchNode(n)) count++;
        for (const c of n.children) walk(c);
      };
      for (const r of this.roots) walk(r);
      return count;
    },

    activeSeats() {
      if (!this.matchDetails || !Array.isArray(this.matchDetails.seats)) return [];
      return this.matchDetails.seats.filter(s => s.playerId !== null && s.playerId !== undefined);
    },

    selectedIsPool() {
      if (!this.selectedNode || !this.matchDetails || this.matchDetails.individualMatch) return false;
      // A stage with just leaf children is still a stage, not a pulje.
      const name = String(this.matchDetails.matchName || this.selectedNode.matchName || this.selectedNode.name || '');
      if (/^\s*stage\s*\d+\b/i.test(name)) return false;
      const children = Array.isArray(this.selectedNode.children) ? this.selectedNode.children : [];
      return children.length > 0 && children.every(child =>
        !child.children || child.children.length === 0
      );
    },

    selectedIsStageWithPools() {
      if (!this.selectedNode || !this.matchDetails) return false;
      // Stage grouping nodes must be detected even when the detail response
      // reports an unexpected individualMatch flag or has empty seats.
      const stageName = String(this.matchDetails.matchName || this.selectedNode.matchName || this.selectedNode.name || '');
      if (/^\s*stage\s*\d+\b/i.test(stageName)) return true;
      if (this.matchDetails.individualMatch || this.selectedIsPool) return false;

      // Stage data may have empty child puljer after an incoming-seat change.
      // Keep the incoming-stage UI available even when those children do not
      // currently contain playable matches; the API will report any errors.
      const name = String(this.matchDetails.matchName || this.selectedNode.matchName || this.selectedNode.name || '');
      if (/^\s*stage\s*\d+\b/i.test(name)) return true;

      const children = Array.isArray(this.selectedNode.children) ? this.selectedNode.children : [];
      if (!children.length) return false;

      // A stage can contain both its own pools AND the next stage as another
      // grouping child in the generated match tree.  The old check required
      // every child to be a pool, so e.g. Group stage -> [pulje 1, pulje 2,
      // Semi-finals] was not recognised as a stage.  It is enough that at
      // least one direct child is a real pool (a grouping node whose direct
      // children are playable leaf matches).
      return children.some(child => {
        const grandchildren = Array.isArray(child.children) ? child.children : [];
        return grandchildren.length > 0 && grandchildren.every(grandchild =>
          !grandchild.children || grandchild.children.length === 0
        );
      });
    },

    selectedVenueLabel() {
      if (!this.matchDetails || !this.matchDetails.venue) return 'Not assigned';
      return this.matchDetails.venue.name || ('Venue #' + this.matchDetails.venue.facilityId);
    },

    scoreDirectionText() {
      if (!this.matchDetails || !this.matchDetails.matchRules) return '';
      const from = Number(this.matchDetails.matchRules.playFrom);
      const to = Number(this.matchDetails.matchRules.playTo);
      if (!Number.isFinite(from) || !Number.isFinite(to)) return '';
      const direction = to < from ? 'lower accumulated stage score is better' : 'higher accumulated stage score is better';
      return 'Winner finishes on ' + to + '; ' + direction;
    },

    hasPlayTo() {
      if (!this.matchDetails || !this.matchDetails.matchRules) return false;
      const to = Number(this.matchDetails.matchRules.playTo);
      return Number.isFinite(to);
    },

    scoreMarginText() {
      if (this.activeSeats.length !== 2 || !this.hasPlayTo) return '';
      const a = this.activeSeats[0];
      const b = this.activeSeats[1];
      const aScore = Number(a.resultPoints);
      const bScore = Number(b.resultPoints);
      const bothEntered =
        a.resultPoints !== '' && a.resultPoints !== null && a.resultPoints !== undefined &&
        b.resultPoints !== '' && b.resultPoints !== null && b.resultPoints !== undefined &&
        Number.isFinite(aScore) && Number.isFinite(bScore);
      if (!bothEntered) return '';
      return 'Score difference: ' + Math.abs(aScore - bScore);
    },

    poolMatrixCompletedMatches() {
      let complete = 0;
      for (const match of this.poolMatrixMatches) {
        if (!match || !Array.isArray(match.seats) || match.seats.length !== 2) continue;
        const a = match.seats[0];
        const b = match.seats[1];
        const ac = this.poolMatrixCells[this.poolMatrixPairKey(a.playerId, b.playerId, a.playerId, match.matchId)];
        const bc = this.poolMatrixCells[this.poolMatrixPairKey(a.playerId, b.playerId, b.playerId, match.matchId)];
        if (!ac || !bc) continue;
        const av = ac.value;
        const bv = bc.value;
        const playTo = Number(match.matchRules && match.matchRules.playTo);
        const both = av !== null && av !== '' && bv !== null && bv !== '' &&
          Number.isFinite(Number(av)) && Number.isFinite(Number(bv));
        if (!both || !Number.isFinite(playTo)) continue;
        const aFinish = this.matchSeatFinish(match, a);
        const bFinish = this.matchSeatFinish(match, b);
        if ((Number(av) === aFinish) !== (Number(bv) === bFinish)) complete++;
      }
      return complete;
    },

    filteredPlayerFinderPlayers() {
      const q = (this.playerFinderQuery || '').trim().toLowerCase();
      if (!q) return [];
      return this.playerFinderPlayers
        .filter(player => {
          const hay = [
            player.playerName || '',
            player.playerId || '',
            player.mmr === null || player.mmr === undefined ? '' : player.mmr
          ].join(' ').toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 20);
    },

    poolMatrixDirtyCount() {
      const dirty = new Set();
      for (const key of Object.keys(this.poolMatrixCells)) {
        const cell = this.poolMatrixCells[key];
        const now = cell && cell.value !== '' && cell.value !== null && cell.value !== undefined
          ? Number(cell.value)
          : null;
        const before = cell && cell.originalValue !== '' && cell.originalValue !== null && cell.originalValue !== undefined
          ? Number(cell.originalValue)
          : null;
        if (now !== before) dirty.add(cell.matchId);
      }
      return dirty.size;
    },

    poolMatrixIsSeries() {
      const seen = new Set();
      for (const match of this.poolMatrixMatches) {
        if (!match.seats || match.seats.length !== 2) continue;
        const ids = match.seats.map(s => Number(s.playerId)).sort((a,b) => a-b).join(':');
        if (seen.has(ids)) return true;
        seen.add(ids);
      }
      return false;
    },

    poolMatrixStandings() {
      const stats = new Map();
      for (const player of this.poolMatrixPlayers) {
        stats.set(Number(player.playerId), {
          playerId: Number(player.playerId),
          playerName: player.playerName,
          points: 0,
          score: 0,
          played: 0,
          headToHead: 0,
          place: null,
          placeLabel: '–'
        });
      }

      const completed = [];
      for (const match of this.poolMatrixMatches) {
        if (!match || !Array.isArray(match.seats) || match.seats.length !== 2) continue;
        const a = match.seats[0];
        const b = match.seats[1];
        const ac = this.poolMatrixCells[this.poolMatrixPairKey(a.playerId, b.playerId, a.playerId, match.matchId)];
        const bc = this.poolMatrixCells[this.poolMatrixPairKey(a.playerId, b.playerId, b.playerId, match.matchId)];
        if (!ac || !bc) continue;

        const av = ac.value;
        const bv = bc.value;
        const playTo = Number(match.matchRules && match.matchRules.playTo);
        if (av === null || av === '' || bv === null || bv === '' ||
            !Number.isFinite(Number(av)) || !Number.isFinite(Number(bv)) ||
            !Number.isFinite(playTo)) {
          continue;
        }

        const aScore = Number(av);
        const bScore = Number(bv);
        const aWins = aScore === this.matchSeatFinish(match, a);
        const bWins = bScore === this.matchSeatFinish(match, b);
        if (aWins === bWins) continue;

        const winnerId = Number(aWins ? a.playerId : b.playerId);
        const loserId = Number(aWins ? b.playerId : a.playerId);

        const aStanding = stats.get(Number(a.playerId));
        const bStanding = stats.get(Number(b.playerId));
        const winner = stats.get(winnerId);
        const loser = stats.get(loserId);
        if (!winner || !loser || !aStanding || !bStanding) continue;

        winner.points += 1;
        // Score is the sum of the actual final scores the player has recorded
        // in all completed matches. Example with 70 -> 0: 60 + 20 + 0 = 80.
        aStanding.score += aScore;
        bStanding.score += bScore;
        winner.played += 1;
        loser.played += 1;
        completed.push({ winnerId, loserId });
      }

      const firstRules = this.poolMatrixMatches.find(x => x && x.matchRules)?.matchRules || {};
      const playFrom = Number(firstRules.playFrom);
      const playTo = Number(firstRules.playTo);
      // If the game counts down (70 -> 0), lower accumulated score is better.
      // If it counts up (0 -> 70), higher accumulated score is better.
      const higherScoreIsBetter = Number.isFinite(playFrom) && Number.isFinite(playTo)
        ? playTo > playFrom
        : true;

      const orderedBase = [...stats.values()].sort((a, b) =>
        (b.points - a.points) ||
        (higherScoreIsBetter ? (b.score - a.score) : (a.score - b.score)) ||
        a.playerName.localeCompare(b.playerName)
      );

      // Match the backend ordering: points/wins, then accumulated score in the
      // PlayFrom -> PlayTo direction, then head-to-head amongst remaining ties.
      let i = 0;
      while (i < orderedBase.length) {
        const first = orderedBase[i];
        let j = i + 1;
        while (j < orderedBase.length &&
               orderedBase[j].points === first.points &&
               orderedBase[j].score === first.score) {
          j++;
        }

        const tied = orderedBase.slice(i, j);
        if (tied.length > 1) {
          const tiedIds = new Set(tied.map(x => x.playerId));
          for (const row of tied) {
            row.headToHead = completed.filter(x =>
              x.winnerId === row.playerId && tiedIds.has(x.loserId)
            ).length;
          }
          tied.sort((a, b) =>
            (b.headToHead - a.headToHead) ||
            a.playerName.localeCompare(b.playerName)
          );
          orderedBase.splice(i, tied.length, ...tied);
        }
        i = j;
      }

      let place = 1;
      for (let idx = 0; idx < orderedBase.length; idx++) {
        const row = orderedBase[idx];
        if (idx > 0) {
          const prev = orderedBase[idx - 1];
          const same = row.points === prev.points &&
            row.score === prev.score &&
            row.headToHead === prev.headToHead;
          if (!same) place = idx + 1;
        }
        row.place = place;
        const tiedWithPrev = idx > 0 &&
          row.points === orderedBase[idx - 1].points &&
          row.score === orderedBase[idx - 1].score &&
          row.headToHead === orderedBase[idx - 1].headToHead;
        const tiedWithNext = idx < orderedBase.length - 1 &&
          row.points === orderedBase[idx + 1].points &&
          row.score === orderedBase[idx + 1].score &&
          row.headToHead === orderedBase[idx + 1].headToHead;
        row.placeLabel = (tiedWithPrev || tiedWithNext ? '=' : '') + String(place);
      }

      return orderedBase;
    }
  },

  methods: {
    expandAll() {
      this.open = new Set(this.nodes.map(n => n.matchId));
    },

    collapseAll() {
      this.open = new Set();
    },

    authHeaders() {
      const token = localStorage.getItem('token');
      return token ? { Authorization: token } : {};
    },

    displayValue(value) {
      return value === null || value === undefined ? 'Not set' : value;
    },

    resetPoolMatrix() {
      this.poolMatrixLoading = false;
      this.poolMatrixError = '';
      this.poolMatrixMessage = '';
      this.poolMatrixPlayers = [];
      this.poolMatrixMatches = [];
      this.poolMatrixCells = {};
      this.savingPoolMatrix = false;
    },

    resetManualAdvancement() {
      this.manualAdvanceLoading = false;
      this.manualAdvanceState = null;
      this.manualAdvanceAssignments = {};
      this.manualWildcardAssignments = {};
      this.savingManualWildcards = false;
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
      this.savingManualAdvance = false;
    },

    resetStageAdvancement() {
      this.stageAdvanceLoading = false;
      this.stageAdvanceState = null;
      this.stageAdvanceAssignments = {};
      this.stagePoolSeatSelections = {};
      this.stageWildcardAssignments = {};
      this.stageWildcardDestinations = {};
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
      this.savingStageAdvance = false;
    },

    stageAdvanceSources() {
      const incoming = this.stageAdvanceState;
      return incoming && Array.isArray(incoming.sources) ? incoming.sources : [];
    },

    stageAdvancePools() {
      const incoming = this.stageAdvanceState;
      if (incoming && Array.isArray(incoming.pools)) return incoming.pools;
      const firstSource = this.stageAdvanceSources()[0];
      return firstSource && Array.isArray(firstSource.pools) ? firstSource.pools : [];
    },

    stageAdvancePlaceLabel(player) {
      if (!player || player.place === null || player.place === undefined) return '';
      const place = Number(player.place);
      const total = Number(player.sourcePoolPlayerCount || 0);
      if (Number.isFinite(total) && total > 0) {
        return 'place ' + place + ' / ' + total;
      }
      return 'place ' + place;
    },

    stageAdvancePoolLabel(pool) {
      if (!pool) return 'Pool';
      const stage = pool.targetStageName || '';
      const name = pool.matchName || ('Pool #' + pool.matchId);
      return stage && stage !== name ? stage + ' · ' + name : name;
    },

    stageAdvancePoolOptions(player, sourceState) {
      if (!player) return [];
      return this.stageAdvancePools().filter(pool =>
        Number(pool.targetStageMatchId) === Number(player.targetStageMatchId)
      );
    },

    stageAdvanceSelectedCount(poolId) {
      const pool = this.stageAdvancePools().find(item => Number(item.matchId) === Number(poolId));
      return pool ? this.stagePoolSeats(pool).filter(seat => seat.playerId).length : 0;
    },

    stagePoolSeatKey(poolId, type, index) {
      return String(poolId) + ':' + type + ':' + String(index);
    },

    stagePoolSeats(pool) {
      const result = [];
      const count = Number(pool.capacity || 0) + Number(pool.wildcardCapacity || 0);
      for (let i = 0; i < count; i++) {
        const key = this.stagePoolSeatKey(pool.matchId, 'S', i);
        result.push({ key, type: 'S', number: i + 1, playerId: this.stagePoolSeatSelections[key] || '' });
      }
      return result;
    },

    randomizeAllStageSeats() {
      if (!this.matchEditAllowed || this.savingStageAdvance) return;
      const occupied = this.stageAdvancePools().flatMap(pool =>
        this.stagePoolSeats(pool).filter(seat => seat.playerId).map(seat => ({ pool, seat })));
      if (occupied.length < 2) return;
      const original = occupied.map(entry => Number(entry.seat.playerId));
      // A valid random permutation may be identical to the current seating.
      // In particular, two players should have a 50/50 chance of staying or swapping.
      let shuffled = original.slice();
      let valid = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        shuffled = original.slice();
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        valid = occupied.every((entry, i) => this.stagePoolSeatCandidates(entry.pool, entry.seat)
          .some(candidate => Number(candidate.playerId) === shuffled[i]));
        if (valid) break;
      }
      if (!valid) return;
      occupied.forEach((entry, i) => {
        this.$set(this.stagePoolSeatSelections, entry.seat.key, shuffled[i]);
      });
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
    },

    stagePoolSeatCandidates(pool, seat) {
      const result = [];
      const used = new Set();
      for (const source of this.stageAdvanceSources()) {
        for (const player of (source.players || [])) {
          if (Number(player.targetStageMatchId) !== Number(pool.targetStageMatchId)) continue;
          const id = Number(player.playerId);
          if (!used.has(id)) {
            result.push({ playerId: id, label: this.stageWildcardCandidateLabel(player) });
            used.add(id);
          }
        }
        const relevantSlots = (source.wildcardSlots || []).filter(slot =>
          Number(slot.targetStageMatchId) === Number(pool.targetStageMatchId));
        for (const slot of relevantSlots) {
          const id = Number(this.stageWildcardAssignments[String(slot.seatId)] || slot.playerId);
          if (!id || used.has(id)) continue;
          const candidate = (source.wildcardCandidates || []).find(player => Number(player.playerId) === id);
          if (candidate || slot.playerName) {
            result.push({ playerId: id, label: (candidate ? this.stageWildcardCandidateLabel(candidate) : slot.playerName) + ' · wildcard' });
            used.add(id);
          }
        }
      }
      return result;
    },

    stagePoolSeatTaken(playerId, seatKey) {
      if (!playerId) return false;
      return Object.keys(this.stagePoolSeatSelections).some(key =>
        key !== seatKey && Number(this.stagePoolSeatSelections[key]) === Number(playerId));
    },

    stagePoolWildcardSlot(playerId) {
      if (!playerId) return null;
      for (const source of this.stageAdvanceSources()) {
        const slot = (source.wildcardSlots || []).find(item =>
          Number(this.stageWildcardAssignments[String(item.seatId)]) === Number(playerId));
        if (slot) return slot;
      }
      return null;
    },

    rebuildStagePoolSeats() {
      const selections = {};
      const pools = this.stageAdvancePools();
      const sources = this.stageAdvanceSources();
      const wildcardSlots = sources.flatMap(source => source.wildcardSlots || []);
      const qualifiers = sources.flatMap(source => source.players || []);
      const occupied = new Set();

      const seatKeyFor = (pool, index) => this.stagePoolSeatKey(pool.matchId, 'S', index);
      const place = (playerId, poolId, preferredSeatId) => {
        const id = Number(playerId);
        if (!Number.isFinite(id) || id <= 0 || occupied.has(id)) return false;
        const pool = pools.find(p => Number(p.matchId) === Number(poolId));
        if (!pool) return false;
        const count = Number(pool.capacity || 0) + Number(pool.wildcardCapacity || 0);
        const seatIds = Array.isArray(pool.seatIds) ? pool.seatIds.map(Number) : [];
        const wantedIndex = seatIds.indexOf(Number(preferredSeatId));
        const indices = wantedIndex >= 0
          ? [wantedIndex, ...Array.from({length:count},(_,i)=>i).filter(i=>i!==wantedIndex)]
          : Array.from({length:count},(_,i)=>i);
        for (const index of indices) {
          if (index < 0 || index >= count) continue;
          const key = seatKeyFor(pool,index);
          if (!selections[key]) {
            selections[key] = id;
            occupied.add(id);
            return true;
          }
        }
        return false;
      };

      // Preserve exact saved qualifier seats wherever possible.
      for (const player of qualifiers) {
        place(player.playerId, this.stageAdvanceAssignments[String(player.playerId)], player.currentDestinationSeatId);
      }
      // A pulje may have a saved wildcard, even before the incoming-stage seats have
      // been finalized. Use the preferred destination first, then its original pool.
      for (const slot of wildcardSlots) {
        const id = Number(this.stageWildcardAssignments[String(slot.seatId)] || slot.playerId);
        if (!Number.isFinite(id) || id <= 0 || occupied.has(id)) continue;
        const targetStageId = Number(slot.targetStageMatchId);
        const eligiblePools = pools.filter(pool => Number(pool.targetStageMatchId) === targetStageId);
        const preferredPoolId = Number(this.stageWildcardDestinations[String(slot.seatId)] || slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId);
        const choices = [
          ...eligiblePools.filter(pool => Number(pool.matchId) === preferredPoolId),
          ...eligiblePools.filter(pool => Number(pool.matchId) !== preferredPoolId)
        ];
        for (const pool of choices) {
          if (place(id, pool.matchId, slot.seatId)) {
            this.$set(this.stageWildcardDestinations, String(slot.seatId), Number(pool.matchId));
            break;
          }
        }
      }
      this.stagePoolSeatSelections = selections;
    },

    setStagePoolSeat(pool, seat, value) {
      const nextId = value === '' ? null : Number(value);
      const previousId = Number(this.stagePoolSeatSelections[seat.key]) || null;
      if (nextId === previousId) return;
      if (nextId && !this.stagePoolSeatCandidates(pool, seat).some(player => player.playerId === nextId)) {
        this.stageAdvanceError = 'This player is not eligible for this seat.';
        return;
      }

      // Selecting someone who already occupies a seat swaps the two players,
      // rather than disabling the player or silently deleting an assignment.
      const otherKey = nextId ? Object.keys(this.stagePoolSeatSelections).find(key =>
        key !== seat.key && Number(this.stagePoolSeatSelections[key]) === nextId) : null;
      const otherPool = otherKey ? this.stageAdvancePools().find(item =>
        otherKey.startsWith(String(item.matchId) + ':')) : null;
      if (otherKey && (!otherPool || (previousId &&
          !this.stagePoolSeatCandidates(otherPool, { key: otherKey }).some(p => p.playerId === previousId)))) {
        this.stageAdvanceError = 'These players cannot be swapped between these pools.';
        return;
      }

      this.$set(this.stagePoolSeatSelections, seat.key, nextId || '');
      if (otherKey) this.$set(this.stagePoolSeatSelections, otherKey, previousId || '');

      // Update the existing API maps from the final seat positions. The player
      // selected as a wildcard stays bound to its reserved wildcard slot.
      for (const id of [previousId, nextId]) {
        if (!id) continue;
        const destination = this.stageAdvancePools().find(item =>
          this.stagePoolSeats(item).some(s => Number(s.playerId) === id));
        const poolId = destination ? Number(destination.matchId) : null;
        const wildcard = this.stagePoolWildcardSlot(id);
        if (wildcard) this.$set(this.stageWildcardDestinations, String(wildcard.seatId), poolId);
        else this.$set(this.stageAdvanceAssignments, String(id), poolId);
      }
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
    },

    stageAdvancePoolCapacityText(pool) {
      if (!pool) return '';
      const selected = this.stageAdvanceSelectedCount(pool.matchId);
      const totalCapacity = Number(pool.capacity || 0) + Number(pool.wildcardCapacity || 0);
      return selected + ' / ' + totalCapacity + ' places assigned';
    },

    stageWildcardCandidateLabel(player) {
      if (!player) return 'Player';
      const name = player.playerName || ('Player #' + player.playerId);
      const pool = player.sourcePoolName || ('Pool #' + player.sourcePoolMatchId);
      return name + ' · ' + pool + ' · place ' + player.place + ' / ' + Number(player.sourcePoolPlayerCount || 0);
    },

    stageWildcardPoolLabel(slot) {
      if (!slot) return 'Wildcard';
      const stage = slot.targetStageName || '';
      const pool = slot.destinationPoolName || ('Pool #' + slot.destinationPoolMatchId);
      return stage && stage !== pool ? stage + ' · ' + pool : pool;
    },

    stageWildcardPoolOptions(slot, sourceState) {
      if (!slot) return [];
      return this.stageAdvancePools().filter(pool =>
        Number(pool.targetStageMatchId) === Number(slot.targetStageMatchId)
      );
    },

    stageWildcardSelectedCandidate(slot, sourceState) {
      if (!slot || !sourceState || !Array.isArray(sourceState.wildcardCandidates)) return null;
      const playerId = this.stageWildcardAssignments[String(slot.seatId)];
      if (playerId === null || playerId === undefined || playerId === '') return null;
      return sourceState.wildcardCandidates.find(player => Number(player.playerId) === Number(playerId)) || null;
    },

    stageWildcardCandidateGroups(sourceState) {
      const candidates = sourceState && Array.isArray(sourceState.wildcardCandidates)
        ? sourceState.wildcardCandidates
        : [];
      const groups = new Map();

      for (const player of candidates) {
        const poolId = Number(player.sourcePoolMatchId);
        if (!groups.has(poolId)) {
          groups.set(poolId, {
            poolId: poolId,
            poolName: player.sourcePoolName || ('Pool #' + poolId),
            players: []
          });
        }
        groups.get(poolId).players.push(player);
      }

      return [...groups.values()]
        .map(group => {
          group.players.sort((a, b) => Number(a.place || 0) - Number(b.place || 0) || Number(a.playerId) - Number(b.playerId));
          return group;
        })
        .sort((a, b) => Number(a.poolId) - Number(b.poolId));
    },

    setStageWildcardDestination(seatId, poolId) {
      this.$set(
        this.stageWildcardDestinations,
        String(seatId),
        poolId === null || poolId === undefined || poolId === '' ? null : Number(poolId)
      );
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
    },

    stageWildcardPlayerUsedElsewhere(playerId, seatId) {
      const wanted = Number(playerId);
      const usedAsWildcard = Object.keys(this.stageWildcardAssignments).some(key =>
        Number(key) !== Number(seatId) && Number(this.stageWildcardAssignments[key]) === wanted
      );
      if (usedAsWildcard) return true;

      return this.stageAdvanceSources().some(sourceState =>
        Array.isArray(sourceState.players) &&
        sourceState.players.some(player => Number(player.playerId) === wanted)
      );
    },

    setStageWildcardPlayer(seatId, playerId) {
      this.$set(
        this.stageWildcardAssignments,
        String(seatId),
        playerId === null || playerId === undefined || playerId === '' ? null : Number(playerId)
      );
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
    },

    applyStageAdvancementState(state) {
      this.stageAdvanceState = state || null;
      this.stagePoolSeatSelections = {};
      this.stageAdvanceAssignments = {};
      this.stageWildcardAssignments = {};
      this.stageWildcardDestinations = {};
      if (!state) return;

      const sources = Array.isArray(state.sources) ? state.sources : [];
      for (const sourceState of sources) {
        if (Array.isArray(sourceState.players)) {
          for (const player of sourceState.players) {
            this.$set(
              this.stageAdvanceAssignments,
              String(player.playerId),
              player.currentDestinationPoolMatchId === null || player.currentDestinationPoolMatchId === undefined
                ? null
                : Number(player.currentDestinationPoolMatchId)
            );
          }
        }

        if (Array.isArray(sourceState.wildcardSlots)) {
          for (const slot of sourceState.wildcardSlots) {
            this.$set(
              this.stageWildcardAssignments,
              String(slot.seatId),
              slot.playerId === null || slot.playerId === undefined ? null : Number(slot.playerId)
            );
            this.$set(
              this.stageWildcardDestinations,
              String(slot.seatId),
              (slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId) === null || (slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId) === undefined
                ? null
                : Number(slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId)
            );
          }
        }
      }
      this.rebuildStagePoolSeats();
    },

    async loadStageAdvancement(stageMatchId) {
      this.stageAdvanceLoading = true;
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(stageMatchId) + '/advancement/stage/incoming',
          { headers: this.authHeaders() }
        );
        this.applyStageAdvancementState(res.data);
      } catch (e) {
        console.error(e);
        this.stageAdvanceState = null;
        this.stageAdvanceAssignments = {};
        this.stageWildcardAssignments = {};
        this.stageWildcardDestinations = {};
        if (e.response && e.response.status === 401) {
          this.stageAdvanceError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.status === 403) {
          this.stageAdvanceError = 'You do not have permission to manage advancement for this tournament.';
        } else if (e.response && e.response.status === 404) {
          this.stageAdvanceError = 'The incoming-stage advancement API endpoint was not found. Restart PoolApi after updating the backend.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.stageAdvanceError = e.response.data.message;
        } else {
          this.stageAdvanceError = 'Could not load the players coming into this stage.';
        }
      } finally {
        this.stageAdvanceLoading = false;
      }
    },

    setStageAdvanceDestination(playerId, poolId) {
      this.$set(
        this.stageAdvanceAssignments,
        String(playerId),
        poolId === null || poolId === undefined || poolId === '' ? null : Number(poolId)
      );
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
    },

    async saveStageAdvancement() {
      if (!this.matchEditAllowed || !this.selectedIsStageWithPools || !this.stageAdvanceState || this.savingStageAdvance) return;

      const sources = this.stageAdvanceSources();
      const pools = this.stageAdvancePools();
      const assignments = [];
      const wildcardAssignments = [];
      const wildcardPlayerIds = [];
      const normalPlayerIds = new Set();

      if (!sources.length) {
        this.stageAdvanceError = 'There are no incoming qualifier or wildcard places for this stage.';
        return;
      }

      // Apply displayed seat assignments before validating and saving them.
      for (const pool of pools) {
        for (const seat of this.stagePoolSeats(pool)) {
          if (!seat.playerId) continue;
          const wildcard = this.stagePoolWildcardSlot(seat.playerId);
          if (wildcard) this.$set(this.stageWildcardDestinations, String(wildcard.seatId), Number(pool.matchId));
          else this.$set(this.stageAdvanceAssignments, String(seat.playerId), Number(pool.matchId));
        }
      }

      for (const sourceState of sources) {
        if (!sourceState.stageComplete) {
          this.stageAdvanceError = 'Finish ' + (sourceState.sourceStageName || 'the previous stage') + ' before assigning the incoming qualifiers and wildcards.';
          return;
        }

        const players = Array.isArray(sourceState.players) ? sourceState.players : [];
        const wildcardSlots = Array.isArray(sourceState.wildcardSlots) ? sourceState.wildcardSlots : [];
        const wildcardCandidates = Array.isArray(sourceState.wildcardCandidates) ? sourceState.wildcardCandidates : [];

        for (const player of players) {
          const selectedPoolId = this.stageAdvanceAssignments[String(player.playerId)];
          if (selectedPoolId === null || selectedPoolId === undefined || selectedPoolId === '') {
            this.stageAdvanceError = 'Choose a destination pool for every player who qualified normally.';
            return;
          }

          const allowed = this.stageAdvancePoolOptions(player, sourceState).some(pool =>
            Number(pool.matchId) === Number(selectedPoolId)
          );
          if (!allowed) {
            this.stageAdvanceError = 'One of the selected pools is not in this stage.';
            return;
          }

          normalPlayerIds.add(Number(player.playerId));
          assignments.push({
            playerId: Number(player.playerId),
            destinationPoolMatchId: Number(selectedPoolId),
            destinationSeatId: (() => { const seat = pools.flatMap(p => this.stagePoolSeats(p).map((s,i) => ({p,s,i}))).find(x => Number(x.s.playerId) === Number(player.playerId)); return seat && Array.isArray(seat.p.seatIds) ? Number(seat.p.seatIds[seat.i]) : null; })()
          });
        }

        for (const slot of wildcardSlots) {
          const selectedPlayerId = this.stageWildcardAssignments[String(slot.seatId)];
          const selectedPoolId = this.stageWildcardDestinations[String(slot.seatId)];
          if (selectedPlayerId === null || selectedPlayerId === undefined || selectedPlayerId === '') {
            this.stageAdvanceError = 'Choose an eliminated player for every wildcard place.';
            return;
          }
          if (selectedPoolId === null || selectedPoolId === undefined || selectedPoolId === '') {
            this.stageAdvanceError = 'Choose a destination pool for every wildcard place.';
            return;
          }

          const isEligible = wildcardCandidates.some(player => Number(player.playerId) === Number(selectedPlayerId));
          if (!isEligible) {
            this.stageAdvanceError = 'One of the selected wildcard players is no longer eligible.';
            return;
          }

          const allowedPool = this.stageWildcardPoolOptions(slot, sourceState).some(pool =>
            Number(pool.matchId) === Number(selectedPoolId)
          );
          if (!allowedPool) {
            this.stageAdvanceError = 'One of the selected wildcard pools is not in this stage.';
            return;
          }

          wildcardPlayerIds.push(Number(selectedPlayerId));
          wildcardAssignments.push({
            seatId: Number(slot.seatId),
            playerId: Number(selectedPlayerId),
            destinationPoolMatchId: Number(selectedPoolId),
            destinationSeatId: (() => { const seat = pools.flatMap(p => this.stagePoolSeats(p).map((s,i) => ({p,s,i}))).find(x => Number(x.s.playerId) === Number(selectedPlayerId)); return seat && Array.isArray(seat.p.seatIds) ? Number(seat.p.seatIds[seat.i]) : null; })()
          });
        }
      }

      if (new Set(wildcardPlayerIds).size !== wildcardPlayerIds.length) {
        this.stageAdvanceError = 'The same player cannot use more than one wildcard place.';
        return;
      }

      if (wildcardPlayerIds.some(playerId => normalPlayerIds.has(playerId))) {
        this.stageAdvanceError = 'A player who already qualified normally cannot also be selected as a wildcard.';
        return;
      }

      for (const pool of pools) {
        const selected = this.stageAdvanceSelectedCount(pool.matchId);
        const totalCapacity = Number(pool.capacity || 0) + Number(pool.wildcardCapacity || 0);
        if (selected > totalCapacity) {
          this.stageAdvanceError = (pool.matchName || 'A destination pool') +
            ' has ' + selected + ' incoming players selected but only ' + totalCapacity + ' places. Move a player to another pool.';
          return;
        }
      }

      this.savingStageAdvance = true;
      this.stageAdvanceError = '';
      this.stageAdvanceMessage = '';
      const targetStageId = Number(this.stageAdvanceState.targetStageMatchId || this.selectedMatchId);

      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(targetStageId) +
            '/advancement/stage/incoming/manual',
          { assignments: assignments, wildcardAssignments: wildcardAssignments },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        if (this.currentTournamentId) {
          await this.loadMatches(this.currentTournamentId, true);
          const freshNode = this.findTreeNodeById(targetStageId);
          if (freshNode) {
            this.selectedNode = freshNode;
            this.selectedMatchId = targetStageId;
            await this.loadMatchDetails(targetStageId);
          }
        }

        await this.loadStageAdvancement(targetStageId);
        this.stageAdvanceMessage = res.data && res.data.message
          ? res.data.message
          : 'Incoming qualifiers and wildcards saved.';
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.stageAdvanceError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.status === 403) {
          this.stageAdvanceError = 'You do not have permission to manage advancement for this tournament.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.stageAdvanceError = e.response.data.message;
        } else {
          this.stageAdvanceError = 'Could not save the incoming qualifiers and wildcards.';
        }
      } finally {
        this.savingStageAdvance = false;
      }
    },

    manualAdvancePlayerPlaceLabel(player) {
      if (!player) return '';
      // The advancement API owns the final places, including Swiss Buchholz,
      // head-to-head and the saved manual tie-break. The local score-matrix
      // preview does not implement all of those rules; showing it here would
      // make a qualified player appear to have another player's place.
      // Use the authoritative result once the pool is complete.
      if (this.manualAdvanceState && this.manualAdvanceState.stageComplete &&
          player.place !== null && player.place !== undefined &&
          Number.isInteger(Number(player.place)) && Number(player.place) > 0) {
        return 'place ' + player.place;
      }
      // During an unfinished pool, retain the live preview when available.
      const standing = this.poolMatrixStanding(player.playerId);
      if (standing && standing.placeLabel && standing.placeLabel !== '–') {
        return 'place ' + standing.placeLabel;
      }
      if (player.place !== null && player.place !== undefined) {
        return 'place ' + player.place;
      }
      return '';
    },

    manualAdvanceOptionLabel(player) {
      if (!player) return 'Player';
      const name = player.playerName || ('Player #' + player.playerId);
      const place = this.manualAdvancePlayerPlaceLabel(player);
      return place ? name + ' · ' + place : name;
    },

    manualAdvanceEligiblePlayers() {
      const state = this.manualAdvanceState;
      if (!state || !Array.isArray(state.players) || !Array.isArray(state.destinations)) return [];

      const advancingPlaces = new Set(
        state.destinations
          .filter(destination => destination.configuredForSource)
          .map(destination => Number(destination.autoSelectPlace))
          .filter(place => Number.isInteger(place) && place > 0)
      );

      return state.players
        .filter(player => player && player.place !== null && player.place !== undefined && advancingPlaces.has(Number(player.place)))
        .slice()
        .sort((a, b) => Number(a.place) - Number(b.place) || Number(a.playerId) - Number(b.playerId));
    },

    manualAdvanceEliminatedPlayers() {
      const state = this.manualAdvanceState;
      if (!state || !Array.isArray(state.wildcardCandidates)) return [];
      return state.wildcardCandidates.slice().sort((a, b) => Number(a.place) - Number(b.place));
    },

    savedReplacementForPlayer(playerId) {
      const saved = this.manualReplacementSaved[String(playerId)];
      if (saved === undefined || saved === null) return '';
      const qualified = this.manualAdvanceEligiblePlayers().find(p => Number(p.playerId) === Number(saved));
      return qualified ? this.manualAdvanceOptionLabel(qualified) : 'Player #' + saved;
    },

    manualReplacementOptions(player) {
      const state = this.manualAdvanceState;
      if (!state || !player) return [];
      // The owner can choose exactly which qualified player is withdrawn.
      return this.manualAdvanceEligiblePlayers().map(qualified => {
        const seat = (state.destinations || []).find(d => Number(d.playerId) === Number(qualified.playerId));
        return {
          playerId: Number(qualified.playerId),
          label: this.manualAdvanceOptionLabel(qualified) +
            (seat ? ' · ' + this.manualAdvanceDestinationLabel(seat) : '')
        };
      });
    },

    setManualReplacement(eliminatedPlayerId, qualifiedPlayerId) {
      const id = qualifiedPlayerId === '' ? null : Number(qualifiedPlayerId);
      this.$set(this.manualReplacementAssignments, String(eliminatedPlayerId), id);
      if (id !== null) this.$set(this.manualWildcardAssignments, String(eliminatedPlayerId), null);
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
    },

    async saveManualReplacements() {
      if (!this.matchEditAllowed || !this.manualAdvanceState) return;
      const changes = Object.entries(this.manualReplacementAssignments).filter(([playerId, selected]) => {
        const previous = this.manualReplacementSaved[String(playerId)];
        const oldId = previous == null || previous === '' ? null : Number(previous);
        const newId = selected == null || selected === '' ? null : Number(selected);
        return oldId !== newId;
      }).map(([playerId, selected]) => ({
        eliminatedPlayerId: Number(playerId),
        qualifiedPlayerId: selected == null || selected === '' ? null : Number(selected)
      }));
      if (!changes.length) return;
      if (changes.some(item => item.qualifiedPlayerId != null &&
          this.manualWildcardAssignments[String(item.eliminatedPlayerId)] != null)) {
        this.manualAdvanceError = 'Remove the wildcard selection before replacing a qualified player.';
        return;
      }
      const selected = Object.values(this.manualReplacementAssignments)
        .filter(x => x !== null && x !== undefined && x !== '').map(Number);
      if (new Set(selected).size !== selected.length) {
        this.manualAdvanceError = 'A qualifying player can only be replaced once.';
        return;
      }
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
      try {
        const endpoint = PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(this.selectedMatchId) + '/advancement/replace';
        const headers = this.authHeaders();
        // Restore old qualification routes before applying any new replacements.
        for (const item of changes.filter(x => x.qualifiedPlayerId == null)) {
          await axios.delete(endpoint + '/' + encodeURIComponent(item.eliminatedPlayerId), {headers});
        }
        for (const item of changes.filter(x => x.qualifiedPlayerId != null)) {
          await axios.post(endpoint, item,
            {headers:Object.assign({'Content-Type':'application/json; charset=utf-8'},headers)});
        }
        await this.loadManualAdvancement(this.selectedMatchId);
        if (this.manualAdvanceError) throw new Error(this.manualAdvanceError);
        for (const item of changes) {
          const saved = this.manualReplacementSaved[String(item.eliminatedPlayerId)];
          if ((saved == null ? null : Number(saved)) !== item.qualifiedPlayerId)
            throw new Error('The replacement change for player ' + item.eliminatedPlayerId + ' was not saved.');
        }
        this.manualAdvanceMessage = 'Player replacement changes saved.';
      } catch(e) {
        this.manualAdvanceError = (e.response && e.response.data && e.response.data.message) ||
          e.message || 'Could not save the player replacement change.';
      }
    },

    manualWildcardSeatsForPlayer(player) {
      const state = this.manualAdvanceState;
      if (!state || !Array.isArray(state.wildcardSlots)) return [];
      const ownIds = new Set(this.manualAdvanceEliminatedPlayers().map(x => Number(x.playerId)));
      return state.wildcardSlots.filter(slot =>
        slot.playerId === null || slot.playerId === undefined || ownIds.has(Number(slot.playerId))
      );
    },

    manualWildcardPoolOptions(player) {
      const slots = this.manualWildcardSeatsForPlayer(player);
      const availablePools = this.manualAdvanceState && this.manualAdvanceState.wildcardDestinationPools || [];
      const targetStages = new Set(slots.map(slot => Number(slot.targetStageMatchId)));
      const selectedSeatId = Number(this.manualWildcardAssignments[String(player.playerId)]);
      const currentSlot = slots.find(slot => Number(slot.seatId) === selectedSeatId);
      // A player's own currently occupied destination is not a new swap.
      // Use the saved physical seat, rather than the editable dropdown preference.
      const currentPoolId = currentSlot ? Number(currentSlot.destinationPoolMatchId) : null;
      return availablePools.filter(pool => targetStages.has(Number(pool.targetStageMatchId)))
        .map(pool => {
          const capacity = Number(pool.capacity || 0) + Number(pool.wildcardCapacity || 0);
          const occupied = Number(pool.currentAssignedCount || 0) + Number(pool.wildcardAssignedCount || 0);
          const requiresSwap = capacity > 0 && occupied >= capacity &&
            Number(pool.matchId) !== currentPoolId;
          return {
            poolId: Number(pool.matchId),
            name: (pool.targetStageName || 'Next stage') + ' · ' +
              (pool.matchName || ('pulje #' + pool.matchId)) +
              (requiresSwap ? ' (Swap with player)' : ''),
            requiresSwap,
            seats: slots
          };
        });
    },

    manualWildcardPoolOptionsLegacy(player) {
      const slots = this.manualWildcardSeatsForPlayer(player);
      const pools = new Map();
      for (const slot of slots) {
        const poolId = Number(slot.destinationPoolMatchId);
        if (!poolId || !Number.isFinite(poolId)) continue;
        if (!pools.has(poolId)) pools.set(poolId, {
          poolId,
          name: (slot.targetStageName || 'Next stage') + ' · ' +
            (slot.destinationPoolName || ('pulje #' + poolId)),
          seats: []
        });
        pools.get(poolId).seats.push(slot);
      }
      return [...pools.values()];
    },

    manualWildcardPoolSelection(player) {
      const seatId = Number(this.manualWildcardAssignments[String(player.playerId)]);
      const slot = (this.manualAdvanceState && this.manualAdvanceState.wildcardSlots || [])
        .find(x => Number(x.seatId) === seatId);
      if (!slot) return '';
      const preferred = this.manualWildcardDestinationAssignments[String(slot.seatId)];
      return String(preferred || slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId);
    },

    setManualWildcardPool(player, poolId) {
      const seatId = this.manualWildcardAssignments[String(player.playerId)];
      if (seatId === null || seatId === undefined || !poolId) return;
      if (!this.manualWildcardPoolOptions(player).some(x => Number(x.poolId) === Number(poolId))) {
        this.manualAdvanceError = 'Invalid wildcard destination pool.';
        return;
      }
      this.$set(this.manualWildcardDestinationAssignments, String(seatId), Number(poolId));
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
    },

    manualWildcardDefaultSeat(player) {
      const current = this.manualWildcardAssignments[String(player.playerId)];
      if (current !== null && current !== undefined && current !== '') return;
      const available = this.manualWildcardSeatsForPlayer(player)
        .filter(slot => !this.manualWildcardSelectedElsewhere(slot.seatId, player.playerId));
      if (available.length) this.$set(this.manualWildcardAssignments, String(player.playerId), Number(available[0].seatId));
    },

    manualWildcardSelectedElsewhere(seatId, playerId) {
      return Object.keys(this.manualWildcardAssignments).some(key =>
        Number(key) !== Number(playerId) && Number(this.manualWildcardAssignments[key]) === Number(seatId)
      );
    },

    setManualWildcardSeat(playerId, seatId) {
      const id = seatId === '' ? null : Number(seatId);
      if (id !== null) this.$set(this.manualReplacementAssignments, String(playerId), null);
      this.$set(this.manualWildcardAssignments, String(playerId), id);
      this.manualAdvanceMessage = '';
      this.manualAdvanceError = '';
    },

    async saveManualWildcards() {
      if (!this.matchEditAllowed || !this.manualAdvanceState || this.savingManualWildcards) return;
      const used = new Set();
      const assignments = [];
      for (const player of this.manualAdvanceEliminatedPlayers()) {
        const selected = this.manualWildcardAssignments[String(player.playerId)];
        if (selected === null || selected === undefined || selected === '') continue;
        const id = Number(selected);
        if (used.has(id)) {
          this.manualAdvanceError = 'Each wildcard seat can only be assigned once.';
          return;
        }
        used.add(id);
        assignments.push({ destinationSeatId: id, playerId: Number(player.playerId) });
      }
      this.savingManualWildcards = true;
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
      try {
        const response = await axios.post(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(this.selectedMatchId) + '/advancement/wildcards',
          { assignments, preferredDestinations: assignments.map(item => {
            const slot = (this.manualAdvanceState.wildcardSlots || []).find(x => Number(x.seatId) === item.destinationSeatId);
            return { seatId: item.destinationSeatId,
              destinationPoolMatchId: Number(this.manualWildcardDestinationAssignments[String(item.destinationSeatId)] || (slot && slot.preferredDestinationPoolMatchId) || (slot && slot.destinationPoolMatchId)) };
          }) },
          { headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, this.authHeaders()) }
        );
        this.applyManualAdvancementState(response.data.state);
        this.manualAdvanceMessage = 'Wildcard players saved. They will appear in the incoming stage.';
      } catch (e) {
        this.manualAdvanceError = (e.response && e.response.data && e.response.data.message) ||
          (e.response ? 'Could not save wildcard players (HTTP ' + e.response.status + ').' :
            'Could not contact PoolApi to save wildcard players.');
      } finally {
        this.savingManualWildcards = false;
      }
    },

    manualAdvanceDestinationLabel(destination) {
      if (!destination) return 'Choose a numbered place';
      const stage = destination.parentMatchName || 'Next stage';
      const pool = destination.matchName || ('pulje #' + destination.matchId);
      const number = Number(destination.seatNumber);
      const base = stage + ' · ' + pool + ' · nr ' + (number > 0 ? number : '?');
      if (destination.requiresPlayerSwap && destination.playerName)
        return base + ' (swap with ' + destination.playerName + ')';
      return base;
    },

    manualAdvanceTargetStageKey(destination) {
      if (!destination) return null;
      if (destination.parentMatchId !== null && destination.parentMatchId !== undefined) {
        return Number(destination.parentMatchId);
      }
      return Number(destination.matchId);
    },

    manualAdvancePoolOptions(player) {
      const state = this.manualAdvanceState;
      if (!state || !player || !Array.isArray(state.destinations)) return [];
      // All actual numbered seats in the next stage can be chosen. The
      // backend exchanges qualification routes atomically when occupied.
      return state.destinations.filter(destination =>
        Number.isInteger(Number(destination.seatId)) && Number(destination.seatNumber) > 0
      );
    },

    setManualAdvanceDestination(playerId, destinationSeatId) {
      const playerKey = String(playerId);
      const newSeatId = Number(destinationSeatId);
      if (!Number.isFinite(newSeatId)) return;

      const oldValue = this.manualAdvanceAssignments[playerKey];
      const oldSeatId = oldValue === null || oldValue === undefined || oldValue === ''
        ? null
        : Number(oldValue);

      // If another qualified player currently occupies the selected destination,
      // swap the two destinations. This makes a two-pool setup editable in one
      // action instead of disabling both alternatives because each is occupied.
      const otherPlayerKey = Object.keys(this.manualAdvanceAssignments).find(otherKey => {
        if (String(otherKey) === playerKey) return false;
        const selected = this.manualAdvanceAssignments[otherKey];
        return selected !== null && selected !== undefined && selected !== '' && Number(selected) === newSeatId;
      });

      if (otherPlayerKey !== undefined) {
        if (oldSeatId === null) {
          this.manualAdvanceError = 'Choose an initial numbered destination for this player before swapping seats.';
          return;
        }
        this.$set(this.manualAdvanceAssignments, otherPlayerKey, oldSeatId);
      }

      this.$set(this.manualAdvanceAssignments, playerKey, newSeatId);
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
    },

    applyManualAdvancementState(state) {
      this.manualAdvanceState = state || null;
      this.manualAdvanceAssignments = {};
      this.manualWildcardAssignments = {};
      this.manualReplacementAssignments = {};
      this.manualReplacementSaved = {};
      for (const replacement of (state && state.replacements || [])) {
        const key = String(replacement.replacementPlayerId);
        this.$set(this.manualReplacementSaved, key, Number(replacement.qualifiedPlayerId));
        // The selection must always reflect the saved choice, so users can
        // change it immediately after opening the pulje.
        this.$set(this.manualReplacementAssignments, key, Number(replacement.qualifiedPlayerId));
      }
      this.manualWildcardDestinationAssignments = {};
      if (state && Array.isArray(state.wildcardCandidates) && Array.isArray(state.wildcardSlots)) {
        for (const player of state.wildcardCandidates) {
          const existing = state.wildcardSlots.find(slot => Number(slot.playerId) === Number(player.playerId));
          this.$set(this.manualWildcardAssignments, String(player.playerId), existing ? Number(existing.seatId) : null);
          if (existing) this.$set(this.manualWildcardDestinationAssignments, String(existing.seatId), Number(existing.preferredDestinationPoolMatchId || existing.destinationPoolMatchId));
        }
      }
      if (!state || !Array.isArray(state.destinations) || !Array.isArray(state.players)) return;

      const eligiblePlayers = this.manualAdvanceEligiblePlayers();
      for (const player of eligiblePlayers) {
        let destination = state.destinations.find(item =>
          item.playerId !== null && item.playerId !== undefined && Number(item.playerId) === Number(player.playerId)
        );

        // If automatic advancement has not populated the target yet, default to
        // the seat originally configured for this finishing place.
        if (!destination) {
          destination = state.destinations.find(item =>
            item.configuredForSource && Number(item.autoSelectPlace) === Number(player.place)
          );
        }

        this.$set(
          this.manualAdvanceAssignments,
          String(player.playerId),
          destination ? Number(destination.seatId) : null
        );
      }
    },

    async loadManualAdvancement(stageMatchId) {
      this.manualAdvanceLoading = true;
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(stageMatchId) + '/advancement',
          { headers: this.authHeaders() }
        );
        this.applyManualAdvancementState(res.data);
      } catch (e) {
        console.error(e);
        this.manualAdvanceState = null;
        this.manualAdvanceAssignments = {};
        if (e.response && e.response.status === 401) {
          this.manualAdvanceError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.status === 403) {
          this.manualAdvanceError = 'You do not have permission to manage advancement for this tournament.';
        } else if (e.response && e.response.status === 404) {
          this.manualAdvanceError = 'The advancement API endpoint was not found. Update MatchResultController.cs and restart PoolApi.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.manualAdvanceError = e.response.data.message;
        } else {
          this.manualAdvanceError = 'Could not load destination pools.';
        }
      } finally {
        this.manualAdvanceLoading = false;
      }
    },

    async saveManualAdvancement() {
      if (!this.matchEditAllowed || !this.selectedIsPool || !this.manualAdvanceState || this.savingManualAdvance) return;
      if (!this.manualAdvanceState.stageComplete) {
        this.manualAdvanceError = 'Finish all matches in this pool before choosing the destination pools.';
        return;
      }

      const destinations = Array.isArray(this.manualAdvanceState.destinations)
        ? this.manualAdvanceState.destinations
        : [];
      const advancingPlayers = this.manualAdvanceEligiblePlayers();
      if (!destinations.length) {
        this.manualAdvanceError = 'No next-stage pools are configured for this pool.';
        return;
      }
      if (!advancingPlayers.length) {
        this.manualAdvanceError = 'The advancing players could not be determined yet.';
        return;
      }

      const destinationToPlayer = {};
      for (const player of advancingPlayers) {
        const selectedSeatId = this.manualAdvanceAssignments[String(player.playerId)];
        if (selectedSeatId === null || selectedSeatId === undefined || selectedSeatId === '') {
          this.manualAdvanceError = 'Choose a destination pool for every advancing player.';
          return;
        }

        const seatId = Number(selectedSeatId);
        const allowed = this.manualAdvancePoolOptions(player).some(destination => Number(destination.seatId) === seatId);
        if (!allowed) {
          this.manualAdvanceError = 'Invalid destination for ' + (player.playerName || 'Player #' + player.playerId) + '. Select an existing numbered seat in the next stage.';
          return;
        }
        if (destinationToPlayer[String(seatId)] !== undefined) {
          const other = advancingPlayers.find(candidate => Number(candidate.playerId) === destinationToPlayer[String(seatId)]);
          const seat = destinations.find(destination => Number(destination.seatId) === seatId);
          this.manualAdvanceError = (player.playerName || 'Player #' + player.playerId) + ' and ' +
            (other && other.playerName || 'another player') + ' cannot both use ' +
            this.manualAdvanceDestinationLabel(seat) + '. Choose different numbered places.';
          return;
        }
        destinationToPlayer[String(seatId)] = Number(player.playerId);
      }

      const assignments = advancingPlayers.map(player => ({
        destinationSeatId: Number(this.manualAdvanceAssignments[String(player.playerId)]),
        playerId: Number(player.playerId)
      }));

      this.savingManualAdvance = true;
      this.manualAdvanceError = '';
      this.manualAdvanceMessage = '';
      const sourcePoolId = Number(this.selectedMatchId);

      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(sourcePoolId) + '/advancement/manual',
          { assignments: assignments },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        if (res.data && res.data.state) {
          this.applyManualAdvancementState(res.data.state);
        } else {
          await this.loadManualAdvancement(sourcePoolId);
        }

        if (this.currentTournamentId) {
          await this.loadMatches(this.currentTournamentId, true);
          const freshNode = this.findTreeNodeById(sourcePoolId);
          if (freshNode) {
            this.selectedNode = freshNode;
            this.selectedMatchId = sourcePoolId;
            await this.loadMatchDetails(sourcePoolId);
            await this.loadPoolMatrix(freshNode);
          }
        }

        this.manualAdvanceMessage = res.data && res.data.message
          ? res.data.message
          : 'Destination pools saved.';
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.manualAdvanceError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.status === 403) {
          this.manualAdvanceError = 'You do not have permission to manage advancement for this tournament.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.manualAdvanceError = e.response.data.message;
        } else {
          this.manualAdvanceError = 'Could not save destination pools.';
        }
      } finally {
        this.savingManualAdvance = false;
      }
    },

    poolMatrixPairKey(playerA, playerB, ownerPlayerId, matchId = null) {
      const a = Number(playerA);
      const b = Number(playerB);
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      return (matchId === null ? 'pair:' + low + ':' + high : 'match:' + Number(matchId)) + ':' + Number(ownerPlayerId);
    },

    poolMatrixCell(playerId, opponentId, matchId = null) {
      if (Number(playerId) === Number(opponentId)) return null;
      return this.poolMatrixCells[this.poolMatrixPairKey(playerId, opponentId, playerId, matchId)] || null;
    },

    poolMatrixGameCell(playerId, match) {
      if (!match || !match.seats || !match.seats.some(s => Number(s.playerId) === Number(playerId))) return null;
      return this.poolMatrixCells['match:' + Number(match.matchId) + ':' + Number(playerId)] || null;
    },

    poolMatrixStanding(playerId) {
      return this.poolMatrixStandings.find(x => Number(x.playerId) === Number(playerId)) || {
        points: 0,
        score: 0,
        placeLabel: '–'
      };
    },

    matchSeatFinish(match, seat) {
      const rules = match && match.matchRules || {};
      const from = rules.playFrom == null ? NaN : Number(rules.playFrom);
      const to = rules.playTo == null ? NaN : Number(rules.playTo);
      const handicap = seat && seat.handicapPlayTo != null ? Number(seat.handicapPlayTo) : NaN;
      return Number.isFinite(to) && (to === 0 || (Number.isFinite(from) && to < from))
        ? to : (Number.isInteger(handicap) && handicap > 0 ? handicap : to);
    },
    matchSeatStart(match, seat) {
      const rules = match && match.matchRules || {};
      const from = rules.playFrom == null ? NaN : Number(rules.playFrom);
      const to = rules.playTo == null ? NaN : Number(rules.playTo);
      const handicap = seat && seat.handicapPlayTo != null ? Number(seat.handicapPlayTo) : NaN;
      return Number.isFinite(to) && (to === 0 || (Number.isFinite(from) && to < from)) &&
        Number.isInteger(handicap) && handicap > 0 ? handicap : (Number.isFinite(from) ? from : (to === 0 ? Number.MAX_SAFE_INTEGER : 0));
    },
    poolCellFinish(cell) {
      if (!cell) return NaN;
      const from = cell.playFrom == null ? NaN : Number(cell.playFrom);
      const to = cell.playTo == null ? NaN : Number(cell.playTo);
      const handicap = cell.handicapPlayTo == null ? NaN : Number(cell.handicapPlayTo);
      return Number.isFinite(to) && (to === 0 || (Number.isFinite(from) && to < from))
        ? to : (Number.isInteger(handicap) && handicap > 0 ? handicap : to);
    },
    poolCellStart(cell) {
      if (!cell) return NaN;
      const from = cell.playFrom == null ? NaN : Number(cell.playFrom);
      const to = cell.playTo == null ? NaN : Number(cell.playTo);
      const handicap = cell.handicapPlayTo == null ? NaN : Number(cell.handicapPlayTo);
      return Number.isFinite(to) && (to === 0 || (Number.isFinite(from) && to < from)) &&
        Number.isInteger(handicap) && handicap > 0 ? handicap : (Number.isFinite(from) ? from : (to === 0 ? Number.MAX_SAFE_INTEGER : 0));
    },

    poolMatrixCellClass(playerId, opponentId, matchId = null) {
      const cell = this.poolMatrixCell(playerId, opponentId, matchId);
      const other = this.poolMatrixCell(opponentId, playerId, matchId);
      if (!cell || !other) return {};
      const playTo = this.poolCellFinish(cell);
      const otherPlayTo = this.poolCellFinish(other);
      const mine = cell.value === '' || cell.value === null || cell.value === undefined ? null : Number(cell.value);
      const theirs = other.value === '' || other.value === null || other.value === undefined ? null : Number(other.value);
      return {
        matrixWinner: Number.isFinite(playTo) && mine === playTo && theirs !== null && theirs !== otherPlayTo,
        matrixLoser: Number.isFinite(playTo) && theirs === otherPlayTo && mine !== null && mine !== playTo,
        matrixDirty: this.poolMatrixMatchDirty(cell.matchId)
      };
    },

    poolMatrixMatchDirty(matchId) {
      return Object.keys(this.poolMatrixCells).some(key => {
        const cell = this.poolMatrixCells[key];
        if (!cell || Number(cell.matchId) !== Number(matchId)) return false;
        const now = cell.value !== '' && cell.value !== null && cell.value !== undefined ? Number(cell.value) : null;
        const before = cell.originalValue !== '' && cell.originalValue !== null && cell.originalValue !== undefined ? Number(cell.originalValue) : null;
        return now !== before;
      });
    },

    findTreeNodeById(matchId) {
      const wanted = Number(matchId);
      const walk = nodes => {
        for (const node of nodes || []) {
          if (Number(node.matchId) === wanted) return node;
          const found = walk(node.children);
          if (found) return found;
        }
        return null;
      };
      return walk(this.roots);
    },

    async loadPoolMatrix(node) {
      this.poolMatrixLoading = true;
      this.poolMatrixError = '';
      this.poolMatrixMessage = '';
      this.poolMatrixPlayers = [];
      this.poolMatrixMatches = [];
      this.poolMatrixCells = {};

      try {
        const children = node && Array.isArray(node.children) ? node.children : [];
        const childIds = children
          .filter(child => child && child.matchId)
          .map(child => Number(child.matchId));

        if (!childIds.length) {
          this.poolMatrixError = 'This pool has no playable matches.';
          return;
        }

        const responses = await Promise.all(childIds.map(matchId =>
          axios.get(
            PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(matchId),
            { headers: this.authHeaders() }
          )
        ));

        const matches = [];
        const playerMap = new Map();
        const cells = {};

        for (const response of responses) {
          const details = this.normalizeMatchDetails(response.data);
          const assigned = (details.seats || []).filter(seat =>
            seat.playerId !== null && seat.playerId !== undefined
          );

          if (!details.individualMatch || assigned.length !== 2) continue;

          const matrixMatch = Object.assign({}, details, { seats: assigned });
          matches.push(matrixMatch);

          for (const seat of assigned) {
            const id = Number(seat.playerId);
            if (!playerMap.has(id)) {
              playerMap.set(id, {
                playerId: id,
                playerName: seat.playerName || ('Player #' + id)
              });
            }
          }

          const first = assigned[0];
          const second = assigned[1];
          for (const seat of assigned) {
            const opponent = Number(seat.playerId) === Number(first.playerId) ? second : first;
            const key = this.poolMatrixPairKey(first.playerId, second.playerId, seat.playerId, details.matchId);
            cells[key] = {
              matchId: details.matchId,
              matchName: details.matchName,
              seatId: seat.seatId,
              playerId: Number(seat.playerId),
              opponentId: Number(opponent.playerId),
              value: seat.resultPoints === undefined ? null : seat.resultPoints,
              originalValue: seat.resultPoints === undefined ? null : seat.resultPoints,
              originalPlace: seat.resultMatchPlace === undefined ? null : seat.resultMatchPlace,
              playFrom: details.matchRules ? details.matchRules.playFrom : null,
              playTo: details.matchRules ? details.matchRules.playTo : null,
              handicapPlayTo: seat.handicapPlayTo == null ? null : Number(seat.handicapPlayTo)
            };
          }
          // The ordinary opponent-based matrix uses the same cells when each pair plays once.
          for (const seat of assigned) {
            const pairKey = this.poolMatrixPairKey(first.playerId, second.playerId, seat.playerId);
            cells[pairKey] = cells[this.poolMatrixPairKey(first.playerId, second.playerId, seat.playerId, details.matchId)];
          }
        }

        this.poolMatrixMatches = matches.sort((a, b) => Number(a.matchId) - Number(b.matchId));
        this.poolMatrixPlayers = [...playerMap.values()].sort((a, b) =>
          a.playerName.localeCompare(b.playerName, undefined, { numeric: true })
        );
        this.poolMatrixCells = cells;

        if (!this.poolMatrixMatches.length) {
          this.poolMatrixError = 'This pool does not have any two-player matches with assigned players yet.';
        }
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.poolMatrixError = 'You are not logged in, or your login has expired.';
        } else {
          this.poolMatrixError = 'Could not load the pool result table.';
        }
      } finally {
        this.poolMatrixLoading = false;
      }
    },

    onPoolMatrixInput(playerId, opponentId, rawValue, matchId = null) {
      if (!this.matchEditAllowed) return;
      const cell = this.poolMatrixCell(playerId, opponentId, matchId);
      const other = this.poolMatrixCell(opponentId, playerId, matchId);
      if (!cell || !other) return;

      this.poolMatrixError = '';
      this.poolMatrixMessage = '';

      if (rawValue === '' || rawValue === null || rawValue === undefined) {
        this.$set(cell, 'value', null);
        this.$set(other, 'value', null);
        return;
      }

      const value = Number(rawValue);
      if (!Number.isFinite(value)) return;

      this.$set(cell, 'value', value);

      const playTo = this.poolCellFinish(cell);
      const otherFinish = this.poolCellFinish(other);
      if (Number.isFinite(playTo) && Number.isFinite(otherFinish)) {
        if (value !== playTo) {
          this.$set(other, 'value', otherFinish);
        } else if (Number(other.value) === otherFinish) {
          this.$set(other, 'value', null);
        }
      }
    },

    resetPoolMatrixChanges() {
      for (const key of Object.keys(this.poolMatrixCells)) {
        const cell = this.poolMatrixCells[key];
        this.$set(cell, 'value', cell.originalValue);
      }
      this.poolMatrixError = '';
      this.poolMatrixMessage = '';
    },

    validatePoolMatrixMatch(match) {
      if (!match || !Array.isArray(match.seats) || match.seats.length !== 2) {
        return { action: 'skip' };
      }

      const a = match.seats[0];
      const b = match.seats[1];
      const ac = this.poolMatrixCell(a.playerId, b.playerId, match.matchId);
      const bc = this.poolMatrixCell(b.playerId, a.playerId, match.matchId);
      if (!ac || !bc) return { action: 'skip' };

      const dirty = this.poolMatrixMatchDirty(match.matchId);
      if (!dirty) return { action: 'skip' };

      const emptyA = ac.value === '' || ac.value === null || ac.value === undefined;
      const emptyB = bc.value === '' || bc.value === null || bc.value === undefined;
      const hadOriginal = ac.originalValue !== null || bc.originalValue !== null ||
        ac.originalPlace !== null || bc.originalPlace !== null;

      if (emptyA && emptyB) {
        return hadOriginal
          ? { action: 'clear', matchId: match.matchId, matchName: match.matchName }
          : { action: 'skip' };
      }

      if (emptyA || emptyB) {
        return { error: (match.matchName || ('Match #' + match.matchId)) + ': enter both final scores, or clear both cells.' };
      }

      const aScore = Number(ac.value);
      const bScore = Number(bc.value);
      if (!Number.isInteger(aScore) || !Number.isInteger(bScore)) {
        return { error: (match.matchName || ('Match #' + match.matchId)) + ': scores must be whole numbers.' };
      }

      const playFrom = Number(match.matchRules && match.matchRules.playFrom);
      const playTo = Number(match.matchRules && match.matchRules.playTo);
      if (!Number.isFinite(playTo)) {
        return { error: (match.matchName || ('Match #' + match.matchId)) + ': PlayTo is not configured.' };
      }

      const startA = this.matchSeatStart(match, a), startB = this.matchSeatStart(match, b);
      const finishA = this.matchSeatFinish(match, a), finishB = this.matchSeatFinish(match, b);
      if (aScore < Math.min(startA, finishA) || aScore > Math.max(startA, finishA) ||
          bScore < Math.min(startB, finishB) || bScore > Math.max(startB, finishB)) {
        return { error: (match.matchName || ('Match #' + match.matchId)) + ': scores must be within each player’s handicap distance.' };
      }

      const aWinner = aScore === finishA;
      const bWinner = bScore === finishB;
      if (aWinner === bWinner) {
        return { error: (match.matchName || ('Match #' + match.matchId)) + ': exactly one player must reach their finishing score (' + finishA + ' / ' + finishB + ').' };
      }

      return {
        action: 'save',
        matchId: match.matchId,
        matchName: match.matchName,
        payload: {
          matchId: match.matchId,
          results: [
            {
              seatId: a.seatId,
              resultMatchPlace: aWinner ? 1 : 2,
              resultPoints: aScore
            },
            {
              seatId: b.seatId,
              resultMatchPlace: bWinner ? 1 : 2,
              resultPoints: bScore
            }
          ]
        }
      };
    },

    async savePoolMatrix() {
      if (!this.matchEditAllowed || !this.selectedIsPool || this.savingPoolMatrix) return;

      const changes = [];
      for (const match of this.poolMatrixMatches) {
        const check = this.validatePoolMatrixMatch(match);
        if (check.error) {
          this.poolMatrixError = check.error;
          this.poolMatrixMessage = '';
          return;
        }
        if (check.action !== 'skip') changes.push(check);
      }

      if (!changes.length) {
        this.poolMatrixMessage = 'No pool results have changed.';
        this.poolMatrixError = '';
        return;
      }

      this.savingPoolMatrix = true;
      this.poolMatrixError = '';
      this.poolMatrixMessage = '';

      const poolMatchId = this.selectedMatchId;
      let saved = 0;
      let cleared = 0;
      let latestAdvancement = null;

      try {
        for (const change of changes) {
          let res;
          if (change.action === 'clear') {
            res = await axios.delete(
              PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(change.matchId) + '/result',
              { headers: this.authHeaders() }
            );
            cleared++;
          } else {
            res = await axios.post(
              PoolApiConfig.baseUrl + '/api/match/result',
              change.payload,
              {
                headers: Object.assign(
                  { 'Content-Type': 'application/json; charset=utf-8' },
                  this.authHeaders()
                )
              }
            );
            saved++;
          }

          if (res && res.data && res.data.advancement) {
            latestAdvancement = res.data.advancement;
          }
        }

        if (this.currentTournamentId) {
          await this.loadMatches(this.currentTournamentId, true);
        }

        const freshNode = this.findTreeNodeById(poolMatchId);
        if (freshNode) {
          this.selectedNode = freshNode;
          this.selectedMatchId = poolMatchId;
          await this.loadMatchDetails(poolMatchId);
          await this.loadPoolMatrix(freshNode);
          await this.loadManualAdvancement(poolMatchId);
        }

        this.lastAdvancement = latestAdvancement;
        const pieces = [];
        if (saved) pieces.push(saved + ' match' + (saved === 1 ? '' : 'es') + ' saved');
        if (cleared) pieces.push(cleared + ' match' + (cleared === 1 ? '' : 'es') + ' cleared');
        this.poolMatrixMessage = pieces.join(', ') + '.';
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.poolMatrixError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.poolMatrixError = e.response.data.message;
        } else {
          this.poolMatrixError = 'Could not save all pool results. Any matches saved before the error remain saved.';
        }
      } finally {
        this.savingPoolMatrix = false;
      }
    },

    onSearchInput() {
      if ((this.searchText || '').trim()) this.expandAll();
    },

    formatTournamentDateTime(value) {
      if (!value) return 'date/time unknown';
      const raw = String(value);
      const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (match) {
        return match[3] + '/' + match[2] + '/' + match[1] + ' ' + match[4] + ':' + match[5];
      }
      return raw;
    },

    async loadTournamentOptions(reloadCurrent) {
      this.tournamentsLoading = true;
      this.tournamentListError = '';

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/matches/tournaments',
          { headers: this.authHeaders() }
        );

        this.tournaments = res.data && Array.isArray(res.data.tournaments)
          ? res.data.tournaments
          : [];

        const last = localStorage.getItem('lastTournamentId');
        const current = this.currentTournamentId ? String(this.currentTournamentId) : '';
        const hasId = (id) => !!id && this.tournaments.some(t => String(t.tournamentId) === String(id));

        if (hasId(current)) {
          this.selectedTournamentId = current;
        } else if (hasId(last)) {
          this.selectedTournamentId = String(last);
        } else if (this.tournaments.length === 1) {
          this.selectedTournamentId = String(this.tournaments[0].tournamentId);
        } else {
          this.selectedTournamentId = '';
        }

        if (this.selectedTournamentId && (!this.currentTournamentId || reloadCurrent)) {
          await this.loadMatches(this.selectedTournamentId, !!this.currentTournamentId);
        }
      } catch (e) {
        console.error(e);
        this.tournaments = [];
        this.selectedTournamentId = '';
        if (e.response && e.response.status === 401) {
          this.tournamentListError = 'Unauthorized. Please log in again.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.tournamentListError = e.response.data.message;
        } else {
          this.tournamentListError = 'Could not load tournaments.';
        }
      } finally {
        this.tournamentsLoading = false;
      }
    },

    async loadSelectedTournament() {
      if (!this.selectedTournamentId) return;
      await this.loadMatches(this.selectedTournamentId, false);
    },

    async selectMatch(node) {
      if (!node || !node.matchId) return;
      this.selectedNode = node;
      this.selectedMatchId = node.matchId;
      this.lastAdvancement = null;
      this.venueError = '';
      this.venueMessage = '';
      this.resetPoolMatrix();
      this.resetManualAdvancement();
      this.resetStageAdvancement();
      await this.loadMatchDetails(node.matchId);
      if (this.selectedIsPool) {
        await this.loadPoolMatrix(node);
        await this.loadManualAdvancement(node.matchId);
      } else if (this.selectedIsStageWithPools) {
        await this.loadStageAdvancement(node.matchId);
      }
    },

    normalizeMatchDetails(data) {
      const details = data || {};
      const seats = Array.isArray(details.seats) ? details.seats : [];

      return {
        matchId: details.matchId,
        matchName: details.matchName || '(no name)',
        individualMatch: !!details.individualMatch,
        matchRules: details.matchRules || null,
        venue: details.venue || null,
        schedule: details.schedule || null,
        seats: seats.map(s => ({
          seatId: s.seatId,
          playerId: s.playerId === undefined ? null : s.playerId,
          playerName: s.playerName || null,
          resultMatchPlace: s.resultMatchPlace === undefined ? null : s.resultMatchPlace,
          resultPoints: s.resultPoints === undefined ? null : s.resultPoints,
          handicapPlayTo: s.handicapPlayTo === undefined ? null : s.handicapPlayTo,
          mmr: s.mmr === undefined ? null : s.mmr
        }))
      };
    },

    async loadMatchDetails(matchId) {
      this.loadingDetails = true;
      this.resultError = '';
      this.resultMessage = '';
      this.matchDetails = null;

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(matchId),
          { headers: this.authHeaders() }
        );
        this.matchDetails = this.normalizeMatchDetails(res.data);
        this.selectedVenueId = this.matchDetails.venue ? Number(this.matchDetails.venue.facilityId) : null;
        const scheduledFrom = this.matchDetails.schedule ? this.matchDetails.schedule.fromTime : null;
        this.selectedScheduleDate = this.toDateInput(scheduledFrom) || this.todayDateInput();
        this.selectedScheduleFrom = this.toTimeInput(scheduledFrom);
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.resultError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.status === 404) {
          this.resultError = 'The match was not found.';
        } else {
          this.resultError = 'Could not load match details.';
        }
      } finally {
        this.loadingDetails = false;
      }
    },

    todayDateInput() {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      return year + '-' + month + '-' + day;
    },

    toDateInput(value) {
      if (!value) return '';
      const raw = String(value);
      const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return '';
      // Legacy time-only schedules used this fixed placeholder date.
      if (match[1] === '2000' && match[2] === '01' && match[3] === '01') return '';
      return match[1] + '-' + match[2] + '-' + match[3];
    },

    toTimeInput(value) {
      if (!value) return '';
      const raw = String(value);
      const iso = raw.match(/T(\d{2}):(\d{2})/);
      if (iso) return iso[1] + ':' + iso[2];
      const plain = raw.match(/^(\d{1,2}):(\d{2})/);
      if (plain) return String(plain[1]).padStart(2, '0') + ':' + plain[2];
      return '';
    },

    formatDateDisplay(value) {
      const date = this.toDateInput(value);
      if (!date) return '';
      const parts = date.split('-');
      return parts[2] + '/' + parts[1] + '/' + parts[0];
    },

    formatTimeDisplay(value) {
      const time = this.toTimeInput(value);
      return time || 'Not set';
    },

    scheduleDisplay(schedule) {
      if (!schedule || !schedule.fromTime) return 'Date/time not set';
      const date = this.formatDateDisplay(schedule.fromTime);
      const from = this.formatTimeDisplay(schedule.fromTime);
      if (date && from) return date + ' · Starts ' + from;
      return from ? 'Starts ' + from : 'Date/time not set';
    },

    scheduleDateTimeForApi(dateValue, timeValue) {
      const date = (dateValue || '').trim();
      const time = (timeValue || '').trim();
      if (!date || !time) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      if (!/^\d{2}:\d{2}$/.test(time)) return null;
      return date + 'T' + time + ':00';
    },

    timeToMinutes(value) {
      const match = String(value || '').match(/^(\d{2}):(\d{2})$/);
      if (!match) return null;
      return Number(match[1]) * 60 + Number(match[2]);
    },

    async loadMatchEditAccess(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0) return;

      this.editAccessLoading = true;
      this.matchEditAllowed = false;
      this.isTournamentAdmin = false;
      this.isTournamentMatchEditor = false;
      this.editorError = '';
      this.editorMessage = '';

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/match-editors/access',
          { headers: this.authHeaders() }
        );
        const access = res.data && res.data.access ? res.data.access : {};
        this.isTournamentAdmin = !!access.isAdmin;
        this.isTournamentMatchEditor = !!access.isMatchEditor;
        this.matchEditAllowed = !!access.canEditMatches;

        if (this.isTournamentAdmin) {
          await this.loadMatchEditors(tid);
        } else {
          this.editors = [];
        }
      } catch (e) {
        console.error(e);
        this.matchEditAllowed = false;
        this.isTournamentAdmin = false;
        this.isTournamentMatchEditor = false;
        this.editors = [];
        this.editorError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not load match-editor permissions.';
      } finally {
        this.editAccessLoading = false;
      }
    },

    async loadMatchEditors(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0 || !this.isTournamentAdmin) return;

      this.editorsLoading = true;
      this.editorError = '';
      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/match-editors',
          { headers: this.authHeaders() }
        );
        this.editors = res.data && Array.isArray(res.data.editors) ? res.data.editors : [];
      } catch (e) {
        console.error(e);
        this.editors = [];
        this.editorError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not load match editors.';
      } finally {
        this.editorsLoading = false;
      }
    },

    async addMatchEditor() {
      const username = (this.newEditorUsername || '').trim();
      if (!username || !this.currentTournamentId || !this.isTournamentAdmin) return;

      this.savingEditor = true;
      this.editorError = '';
      this.editorMessage = '';
      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/match-editors',
          { userName: username },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );
        this.newEditorUsername = '';
        await this.loadMatchEditors(this.currentTournamentId);
        this.editorMessage = (res.data && res.data.message) ? res.data.message : 'Match editor added.';
      } catch (e) {
        console.error(e);
        this.editorError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not add the match editor.';
      } finally {
        this.savingEditor = false;
      }
    },

    async removeMatchEditor(editor) {
      if (!editor || !editor.userId || !this.currentTournamentId || !this.isTournamentAdmin) return;
      if (!confirm('Remove match-edit access for "' + (editor.userName || editor.userId) + '"?')) return;

      this.savingEditor = true;
      this.editorError = '';
      this.editorMessage = '';
      try {
        await axios.delete(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/match-editors/' + encodeURIComponent(editor.userId),
          { headers: this.authHeaders() }
        );
        await this.loadMatchEditors(this.currentTournamentId);
        this.editorMessage = 'Match editor removed.';
      } catch (e) {
        console.error(e);
        this.editorError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not remove the match editor.';
      } finally {
        this.savingEditor = false;
      }
    },

    async loadPlayerFinderPlayers(tournamentId, preserveSelection) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0) {
        this.playerFinderPlayers = [];
        this.selectedFinderPlayer = null;
        this.playerFinderMatches = [];
        this.playerFinderError = '';
        return;
      }

      this.playerFinderLoading = true;
      this.playerFinderError = '';
      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/player-match-search/players',
          { headers: this.authHeaders() }
        );
        this.playerFinderPlayers = res.data && Array.isArray(res.data.players) ? res.data.players : [];

        if (!preserveSelection) {
          this.playerFinderQuery = '';
          this.selectedFinderPlayer = null;
          this.playerFinderMatches = [];
        } else if (this.selectedFinderPlayer) {
          const selectedId = Number(this.selectedFinderPlayer.playerId);
          const refreshed = this.playerFinderPlayers.find(x => Number(x.playerId) === selectedId);
          if (refreshed) {
            this.selectedFinderPlayer = refreshed;
            await this.loadSelectedPlayerMatches(refreshed);
          } else {
            this.selectedFinderPlayer = null;
            this.playerFinderMatches = [];
          }
        }
      } catch (e) {
        console.error(e);
        this.playerFinderPlayers = [];
        this.playerFinderError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not load players for match search.';
      } finally {
        this.playerFinderLoading = false;
      }
    },

    onPlayerFinderQueryInput() {
      if (!this.selectedFinderPlayer) return;
      const query = (this.playerFinderQuery || '').trim().toLowerCase();
      const selectedName = (this.selectedFinderPlayer.playerName || '').trim().toLowerCase();
      if (query !== selectedName) {
        this.selectedFinderPlayer = null;
        this.playerFinderMatches = [];
      }
    },

    async selectPlayerForMatches(player) {
      if (!player || !player.playerId) return;
      this.selectedFinderPlayer = player;
      this.playerFinderQuery = player.playerName || ('Player #' + player.playerId);
      await this.loadSelectedPlayerMatches(player);
    },

    async loadSelectedPlayerMatches(player) {
      const tid = Number(this.currentTournamentId);
      const playerId = Number(player && player.playerId);
      if (!Number.isFinite(tid) || !Number.isFinite(playerId)) return;

      this.playerFinderMatchesLoading = true;
      this.playerFinderError = '';
      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) +
            '/player-match-search/players/' + encodeURIComponent(playerId) + '/matches',
          { headers: this.authHeaders() }
        );
        this.playerFinderMatches = res.data && Array.isArray(res.data.matches) ? res.data.matches : [];
      } catch (e) {
        console.error(e);
        this.playerFinderMatches = [];
        this.playerFinderError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : "Could not load the player's matches.";
      } finally {
        this.playerFinderMatchesLoading = false;
      }
    },

    clearPlayerFinder() {
      this.playerFinderQuery = '';
      this.selectedFinderPlayer = null;
      this.playerFinderMatches = [];
      this.playerFinderError = '';
    },

    playerMatchScheduleText(match) {
      if (!match || !match.fromTime) return 'Time not set';
      const date = this.formatDateDisplay(match.fromTime);
      const time = this.formatTimeDisplay(match.fromTime);
      if (date && time) return date + ' · ' + time;
      return date || time || 'Time not set';
    },

    async openPlayerMatch(match) {
      if (!match || !match.matchId) return;
      const node = this.findTreeNodeById(Number(match.matchId));
      if (!node) {
        this.playerFinderError = 'This match is not currently available in the tournament tree.';
        return;
      }
      await this.selectMatch(node);
      const panel = document.querySelector('.matchResultPanel');
      if (panel && typeof panel.scrollIntoView === 'function') {
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },

    async loadTournamentPlayers(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0 || !this.isTournamentAdmin) {
        this.tournamentPlayers = [];
        this.playerNameError = '';
        this.playerNameMessage = '';
        return;
      }

      this.playerNamesLoading = true;
      this.playerNameError = '';
      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/players',
          { headers: this.authHeaders() }
        );

        const players = res.data && Array.isArray(res.data.players) ? res.data.players : [];
        this.tournamentPlayers = players.map(player => ({
          playerId: Number(player.playerId),
          playerName: player.playerName || ('Player #' + player.playerId),
          editName: player.playerName || ('Player #' + player.playerId)
        }));
      } catch (e) {
        console.error(e);
        this.tournamentPlayers = [];
        this.playerNameError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not load unregistered players.';
      } finally {
        this.playerNamesLoading = false;
      }
    },

    playerNameChanged(player) {
      if (!player) return false;
      const next = (player.editName || '').trim();
      const current = (player.playerName || '').trim();
      return next.length > 0 && next !== current;
    },

    async renameTournamentPlayer(player) {
      if (!player || !this.currentTournamentId || !this.isTournamentAdmin) return;

      const name = (player.editName || '').trim();
      if (!name) {
        this.playerNameError = 'Player name cannot be empty.';
        this.playerNameMessage = '';
        return;
      }
      if (name.length > 255) {
        this.playerNameError = 'Player name cannot be longer than 255 characters.';
        this.playerNameMessage = '';
        return;
      }
      if (!this.playerNameChanged(player)) return;

      const playerId = Number(player.playerId);
      const selected = this.selectedMatchId;
      this.savingPlayerNameId = playerId;
      this.playerNameError = '';
      this.playerNameMessage = '';

      try {
        const res = await axios.put(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) +
            '/players/' + encodeURIComponent(playerId) + '/name',
          { name: name },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        const message = res.data && res.data.message ? res.data.message : 'Player name saved.';

        // Refresh every view that displays Player.Name: tree, pool matrix, match details and draw list.
        await this.loadMatches(this.currentTournamentId, true);

        if (selected) {
          const freshNode = this.findTreeNodeById(selected);
          if (freshNode) {
            this.selectedNode = freshNode;
            this.selectedMatchId = selected;
            await this.loadMatchDetails(selected);
            if (this.selectedIsPool) {
              await this.loadPoolMatrix(freshNode);
            }
          }
        }

        this.playerNameMessage = message;
      } catch (e) {
        console.error(e);
        this.playerNameError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not save the player name.';
      } finally {
        this.savingPlayerNameId = null;
      }
    },

    async loadPlayerDraw(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0 || !this.isTournamentAdmin) {
        this.drawStatus = null;
        this.drawRegistrations = [];
        this.drawSlots = [];
        this.drawAssignments = {};
        return;
      }

      this.drawLoading = true;
      this.drawError = '';
      this.drawMessage = '';
      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/player-draw',
          { headers: this.authHeaders() }
        );

        this.drawStatus = res.data && res.data.status ? res.data.status : null;
        this.drawRegistrations = res.data && Array.isArray(res.data.registrations) ? res.data.registrations : [];
        this.drawSlots = res.data && Array.isArray(res.data.slots) ? res.data.slots : [];

        const next = {};
        for (const registration of this.drawRegistrations) {
          this.$set(next, String(registration.userId), registration.playerId ? Number(registration.playerId) : '');
        }
        this.drawAssignments = next;
      } catch (e) {
        console.error(e);
        this.drawStatus = null;
        this.drawRegistrations = [];
        this.drawSlots = [];
        this.drawAssignments = {};
        this.drawError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not load the manual player draw.';
      } finally {
        this.drawLoading = false;
      }
    },

    drawSlotTakenByOther(playerId, userId) {
      const target = Number(playerId);
      const owner = Number(userId);
      return Object.keys(this.drawAssignments).some(key => {
        const selected = Number(this.drawAssignments[key]);
        return Number(key) !== owner && selected > 0 && selected === target;
      });
    },

    async savePlayerDraw() {
      if (!this.currentTournamentId || !this.isTournamentAdmin || !this.drawStatus || !this.drawStatus.usePlayerDraw) return;

      const assignments = [];
      const seenPlayers = new Set();
      for (const registration of this.drawRegistrations) {
        const playerId = Number(this.drawAssignments[String(registration.userId)]);
        if (!Number.isFinite(playerId) || playerId <= 0) continue;
        if (seenPlayers.has(playerId)) {
          this.drawError = 'The same Player:n place cannot be assigned to more than one registered player.';
          return;
        }
        seenPlayers.add(playerId);
        assignments.push({ userId: Number(registration.userId), playerId: playerId });
      }

      this.savingDraw = true;
      this.drawError = '';
      this.drawMessage = '';
      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/player-draw',
          { assignments: assignments },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        const savedMessage = res.data && res.data.message ? res.data.message : 'Manual draw saved.';

        // Refresh the tree because Player:n names may now have changed to registered player names.
        const selected = this.selectedMatchId;
        await this.loadMatches(this.currentTournamentId, true);
        if (selected) this.selectedMatchId = selected;
        this.drawMessage = savedMessage;
      } catch (e) {
        console.error(e);
        this.drawError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not save the manual player draw.';
      } finally {
        this.savingDraw = false;
      }
    },

    async loadPoolSchedules(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0) return;

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/pool-schedules',
          { headers: this.authHeaders() }
        );
        const schedules = res.data && Array.isArray(res.data.schedules) ? res.data.schedules : [];
        const next = {};
        for (const schedule of schedules) {
          next[String(schedule.poolMatchId)] = schedule;
        }
        this.poolSchedules = next;
      } catch (e) {
        console.error(e);
        this.poolSchedules = {};
      }
    },

    async loadVenues(tournamentId) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid) || tid <= 0) return;

      this.venueLoading = true;
      this.venueError = '';
      this.venueMessage = '';

      try {
        const res = await axios.get(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(tid) + '/venues',
          { headers: this.authHeaders() }
        );
        this.venues = res.data && Array.isArray(res.data.venues) ? res.data.venues : [];
        this.venueAdminAllowed = true;
      } catch (e) {
        console.error(e);
        this.venues = [];
        if (e.response && e.response.status === 403) {
          this.venueAdminAllowed = false;
          this.venueError = 'Only the tournament administrator can create and assign venues.';
        } else if (e.response && e.response.status === 401) {
          this.venueAdminAllowed = false;
          this.venueError = 'You are not logged in, or your login has expired.';
        } else {
          this.venueAdminAllowed = false;
          this.venueError = (e.response && e.response.data && e.response.data.message)
            ? e.response.data.message
            : 'Could not load tournament venues.';
        }
      } finally {
        this.venueLoading = false;
      }
    },

    async createVenue() {
      const name = (this.newVenueName || '').trim();
      if (!name || !this.currentTournamentId) return;

      this.savingVenue = true;
      this.venueError = '';
      this.venueMessage = '';

      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/venues',
          {
            name: name,
            description: (this.newVenueDescription || '').trim() || null
          },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        this.newVenueName = '';
        this.newVenueDescription = '';
        await this.loadVenues(this.currentTournamentId);
        this.venueMessage = 'Venue created.';

        if (res.data && res.data.venue && this.selectedIsPool && this.selectedVenueId == null) {
          this.selectedVenueId = Number(res.data.venue.facilityId);
        }
      } catch (e) {
        console.error(e);
        this.venueError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not create venue.';
      } finally {
        this.savingVenue = false;
      }
    },

    async deleteVenue(venue) {
      if (!venue || !venue.facilityId || !this.currentTournamentId) return;
      if (!confirm('Delete venue "' + (venue.name || venue.facilityId) + '"?')) return;

      this.savingVenue = true;
      this.venueError = '';
      this.venueMessage = '';

      try {
        await axios.delete(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/venues/' + encodeURIComponent(venue.facilityId),
          { headers: this.authHeaders() }
        );
        await this.loadVenues(this.currentTournamentId);
        if (Number(this.selectedVenueId) === Number(venue.facilityId)) this.selectedVenueId = null;
        this.venueMessage = 'Venue deleted.';
      } catch (e) {
        console.error(e);
        this.venueError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not delete venue.';
      } finally {
        this.savingVenue = false;
      }
    },

    async savePoolSchedule() {
      if (!this.currentTournamentId || !this.matchDetails || !this.selectedIsPool) return;

      this.savingVenue = true;
      this.venueError = '';
      this.venueMessage = '';

      const facilityId = this.selectedVenueId === '' || this.selectedVenueId === null || this.selectedVenueId === undefined
        ? null
        : Number(this.selectedVenueId);
      const dateInput = (this.selectedScheduleDate || '').trim() || null;
      const fromInput = (this.selectedScheduleFrom || '').trim() || null;
      const fromMinutes = fromInput ? this.timeToMinutes(fromInput) : null;

      if (fromInput && fromMinutes === null) {
        this.venueError = 'Enter a valid start time.';
        this.savingVenue = false;
        return;
      }

      if (fromInput && !dateInput) {
        this.venueError = 'Choose a date for the pool.';
        this.savingVenue = false;
        return;
      }

      const fromTime = fromInput ? this.scheduleDateTimeForApi(dateInput, fromInput) : null;
      if (fromInput && !fromTime) {
        this.venueError = 'Enter a valid date and start time.';
        this.savingVenue = false;
        return;
      }

      try {
        const poolMatchId = this.matchDetails.matchId;
        const res = await axios.put(
          PoolApiConfig.baseUrl + '/api/tournament/' + encodeURIComponent(this.currentTournamentId) + '/pool/' + encodeURIComponent(poolMatchId) + '/schedule',
          {
            facilityId: facilityId,
            fromTime: fromTime
          },
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        await this.loadPoolSchedules(this.currentTournamentId);
        await this.loadMatchDetails(poolMatchId);
        this.venueMessage = res.data && res.data.message ? res.data.message : 'Pool schedule saved.';
      } catch (e) {
        console.error(e);
        this.venueError = (e.response && e.response.data && e.response.data.message)
          ? e.response.data.message
          : 'Could not save the pool schedule.';
      } finally {
        this.savingVenue = false;
      }
    },

    setWinner(seat) {
      if (!this.matchEditAllowed || !seat || this.activeSeats.length !== 2) return;
      const match = this.matchDetails;
      for (const current of this.activeSeats) {
        const isWinner = current.seatId === seat.seatId;
        current.resultMatchPlace = isWinner ? 1 : 2;
        const finish = this.matchSeatFinish(match, current);
        if (Number.isFinite(finish)) {
          if (isWinner) current.resultPoints = finish;
          else if (Number(current.resultPoints) === finish) current.resultPoints = null;
        }
      }
      this.resultError = '';
      this.resultMessage = '';
    },

    setLoser(seat) {
      if (!this.matchEditAllowed || !seat || this.activeSeats.length !== 2) return;
      const match = this.matchDetails;
      for (const current of this.activeSeats) {
        const isWinner = current.seatId !== seat.seatId;
        current.resultMatchPlace = isWinner ? 1 : 2;
        const finish = this.matchSeatFinish(match, current);
        if (Number.isFinite(finish)) {
          if (isWinner) current.resultPoints = finish;
          else if (Number(current.resultPoints) === finish) current.resultPoints = null;
        }
      }
      this.resultError = '';
      this.resultMessage = '';
    },

    async clearResult() {
      if (!this.matchEditAllowed || !this.matchDetails || !this.matchDetails.matchId) return;

      this.savingResult = true;
      this.resultError = '';
      this.resultMessage = '';

      try {
        const currentMatchId = this.matchDetails.matchId;
        const res = await axios.delete(
          PoolApiConfig.baseUrl + '/api/match/' + encodeURIComponent(currentMatchId) + '/result',
          { headers: this.authHeaders() }
        );

        for (const seat of this.matchDetails.seats) {
          seat.resultMatchPlace = null;
          seat.resultPoints = null;
        }

        const lastTournamentId = localStorage.getItem('lastTournamentId');
        if (lastTournamentId) {
          await this.loadMatches(lastTournamentId, true);
          await this.loadMatchDetails(currentMatchId);
        }

        this.lastAdvancement = res.data && res.data.advancement ? res.data.advancement : null;
        this.resultMessage = (res.data && res.data.message)
          ? res.data.message
          : 'Result cleared.';
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.resultError = 'You are not logged in, or your login has expired.';
        } else {
          this.resultError = 'Could not clear the result.';
        }
      } finally {
        this.savingResult = false;
      }
    },

    resultRowClass(seat) {
      return {
        winnerRow: Number(seat.resultMatchPlace) === 1,
        loserRow: this.activeSeats.length === 2 && Number(seat.resultMatchPlace) === 2
      };
    },

    validateResult() {
      if (!this.matchDetails || !this.matchDetails.individualMatch) {
        return 'Select a playable match first.';
      }

      if (this.activeSeats.length < 2) {
        return 'The match needs at least two assigned players before a result can be saved.';
      }

      const places = this.activeSeats.map(s => Number(s.resultMatchPlace));
      if (places.some(p => !Number.isInteger(p) || p < 1 || p > this.activeSeats.length)) {
        return 'Choose a finishing place for every player.';
      }

      if (new Set(places).size !== places.length) {
        return 'Each player must have a different finishing place.';
      }

      if (!places.includes(1)) {
        return 'A winner must be selected.';
      }

      // Downward handicap changes the player's starting score, not the finishing
      // score. Upward handicap changes the player's finishing score.
      if (this.activeSeats.length === 2 && this.matchDetails.matchRules) {
        const rules = this.matchDetails.matchRules;
        const from = Number(rules.playFrom);
        const to = Number(rules.playTo);
        const winner = this.activeSeats.find(s => Number(s.resultMatchPlace) === 1);
        const loser = this.activeSeats.find(s => Number(s.resultMatchPlace) === 2);

        if (Number.isFinite(to)) {
          if (!winner || winner.resultPoints === '' || winner.resultPoints === null || winner.resultPoints === undefined) {
            return 'The winner must have a final score.';
          }
          const winnerFinish = this.matchSeatFinish(this.matchDetails, winner);
          const loserFinish = this.matchSeatFinish(this.matchDetails, loser);
          if (Number(winner.resultPoints) !== winnerFinish) {
            return 'The winner must finish on ' + winnerFinish + '.';
          }
          if (!loser || loser.resultPoints === '' || loser.resultPoints === null || loser.resultPoints === undefined || !Number.isFinite(Number(loser.resultPoints))) {
            return "Enter the loser's remaining score so the score difference can be calculated.";
          }
          if (Number(loser.resultPoints) === loserFinish) {
            return 'The loser cannot also finish on ' + loserFinish + '.';
          }
          const loserStart = this.matchSeatStart(this.matchDetails, loser);
          const loserScore = Number(loser.resultPoints);
          if (loserScore < Math.min(loserStart, loserFinish) || loserScore > Math.max(loserStart, loserFinish)) {
            return "The loser's score must be between their starting distance and finishing score.";
          }
        }
      }

      return '';
    },

    async saveResult() {
      if (!this.matchEditAllowed) {
        this.resultError = 'You do not have permission to edit match results for this tournament.';
        this.resultMessage = '';
        return;
      }

      const validation = this.validateResult();
      if (validation) {
        this.resultError = validation;
        this.resultMessage = '';
        return;
      }

      this.savingResult = true;
      this.resultError = '';
      this.resultMessage = '';

      const payload = {
        matchId: this.matchDetails.matchId,
        results: this.activeSeats.map(seat => ({
          seatId: seat.seatId,
          resultMatchPlace: Number(seat.resultMatchPlace),
          resultPoints: seat.resultPoints === '' || seat.resultPoints === null || seat.resultPoints === undefined
            ? null
            : Number(seat.resultPoints)
        }))
      };

      try {
        const currentMatchId = this.matchDetails.matchId;
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/match/result',
          payload,
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        const lastTournamentId = localStorage.getItem('lastTournamentId');
        if (lastTournamentId) {
          await this.loadMatches(lastTournamentId, true);
        }
        await this.loadMatchDetails(currentMatchId);

        this.lastAdvancement = res.data && res.data.advancement ? res.data.advancement : null;

        const message = res.data && res.data.message
          ? res.data.message
          : 'Result saved.';

        const advanced = res.data && res.data.advancement && Array.isArray(res.data.advancement.advancedPlayers)
          ? res.data.advancement.advancedPlayers
          : [];
        const mmrChanges = res.data && res.data.advancement && Array.isArray(res.data.advancement.mmrChanges)
          ? res.data.advancement.mmrChanges
          : [];
        const mmrMessage = res.data && res.data.advancement && res.data.advancement.mmrMessage
          ? res.data.advancement.mmrMessage
          : '';

        const parts = [message];
        if (advanced.length) {
          const moved = advanced.map(x =>
            (x.playerName || ('Player #' + x.playerId)) +
            ' (place ' + x.place + ') → ' +
            (x.destinationMatchName || ('match #' + x.destinationMatchId))
          );
          parts.push(moved.join('; '));
        }
        if (mmrChanges.length) {
          const rating = mmrChanges.map(x => {
            const delta = Number(x.delta || 0);
            return (x.playerName || ('Player #' + x.playerId)) +
              ' ' + (delta >= 0 ? '+' : '') + delta + ' MMR (' + x.before + ' → ' + x.after + ')';
          });
          parts.push('MMR: ' + rating.join('; '));
        } else if (mmrMessage) {
          parts.push(mmrMessage);
        }
        this.resultMessage = parts.join(' ');
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          this.resultError = 'You are not logged in, or your login has expired.';
        } else if (e.response && e.response.data && e.response.data.message) {
          this.resultError = e.response.data.message;
        } else {
          this.resultError = 'Could not save the result.';
        }
      } finally {
        this.savingResult = false;
      }
    },

    async loadMatches(tournamentId, preserveSelection) {
      const tid = Number(tournamentId);
      if (!Number.isFinite(tid)) {
        alert('Please enter a valid TournamentId');
        return;
      }

      try {
        const res = await axios.post(
          PoolApiConfig.baseUrl + '/api/matches',
          tid,
          {
            headers: Object.assign(
              { 'Content-Type': 'application/json; charset=utf-8' },
              this.authHeaders()
            )
          }
        );

        let matches = res.data && res.data.matches !== undefined ? res.data.matches : res.data;
        if (typeof matches === 'string') matches = JSON.parse(matches);

        if (!Array.isArray(matches)) {
          console.log('Unexpected response:', res.data);
          alert('Unexpected response (matches is not an array). Check console.');
          return;
        }

        this.rows = matches;
        this.currentTournamentId = tid;
        this.selectedTournamentId = String(tid);
        await this.loadMatchEditAccess(tid);
        await this.loadTournamentPlayers(tid);
        await this.loadPlayerFinderPlayers(tid, !!preserveSelection);
        await this.loadPlayerDraw(tid);
        await this.loadPoolSchedules(tid);
        await this.loadVenues(tid);
        if (!preserveSelection) {
          this.selectedMatchId = null;
          this.selectedNode = null;
          this.selectedVenueId = null;
          this.selectedScheduleDate = this.todayDateInput();
          this.selectedScheduleFrom = '';
          this.matchDetails = null;
          this.resultError = '';
          this.resultMessage = '';
          this.lastAdvancement = null;
          this.resetPoolMatrix();
        }
        this.expandAll();
        localStorage.setItem('lastTournamentId', String(tid));
      } catch (e) {
        console.error(e);
        if (e.response && e.response.status === 401) {
          alert('Unauthorized. Please log in again.');
        } else {
          alert(e);
        }
      }
    }
  },

  async mounted() {
    const params = new URLSearchParams(location.search);
    const embeddedStage = params.get('embeddedStage') === '1';
    const embeddedPool = params.get('embeddedPool') === '1';
    if (!embeddedStage && !embeddedPool) {
      this.loadTournamentOptions(false);
      return;
    }
    const tournamentId = Number(params.get('tournamentId'));
    const targetId = Number(params.get(embeddedPool ? 'poolId' : 'stageId'));
    if (!Number.isFinite(tournamentId) || tournamentId <= 0 || !Number.isFinite(targetId) || targetId <= 0) return;
    await this.loadMatches(tournamentId, false);
    // Select the real pulje or stage node so the ordinary Matches data loaders run.
    const selected = (() => {
      const walk = items => { for (const node of items) { if (Number(node.matchId) === targetId) return node; const nested = walk(node.children || []); if (nested) return nested; } return null; };
      return walk(this.roots);
    })();
    if (selected) {
      await this.selectMatch(selected);
      // In embedded pulje mode, the advancement panel must load even when
      // the generic match-node classifier does not recognize an unusual pool.
      if (embeddedPool && !this.manualAdvanceState && !this.manualAdvanceLoading)
        await this.loadManualAdvancement(targetId);
    }
  }
});

// Allow the same-origin Visualization popup to call this editor's existing
// save and refresh methods. The Vue instance is otherwise module-local.
window.matchesApp = matchesApp;

// Communication bridge for Visualization when an embedded frame has an opaque/file origin.
// Never rely on direct cross-frame Vue access; browsers correctly block it.
window.addEventListener('message', async function(event) {
  const message = event.data;
  if (!message || message.type !== 'pool-editor-request') return;
  const params = new URLSearchParams(location.search);
  if (params.get('embeddedPool') !== '1' || event.source !== window.parent) return;
  const respond = (result, error) => event.source.postMessage({
    type:'pool-editor-response', requestId:message.requestId, result, error
  }, '*');
  try {
    const poolId=Number(message.poolId);
    if (Number(params.get('poolId')) !== poolId || Number(matchesApp.selectedMatchId) !== poolId)
      throw new Error('The selected pulje is not ready. Reopen it and try again.');
    if (message.action === 'snapshot' || message.action === 'refresh') {
      if (matchesApp.manualAdvanceLoading) throw new Error('Advancement options are loading. Try again.');
      if (message.action === 'refresh' || !matchesApp.manualAdvanceState)
        await matchesApp.loadManualAdvancement(poolId);
      if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      if (!matchesApp.manualAdvanceState) throw new Error('Advancement data is not available for this pulje.');
      const state = matchesApp.manualAdvanceState;
      respond({ destinations:{...matchesApp.manualAdvanceAssignments}, wildcards:{...matchesApp.manualWildcardAssignments},
        wildcardDestinations:{...matchesApp.manualWildcardDestinationAssignments},
        replacements:{...matchesApp.manualReplacementAssignments},
        stageComplete:!!state.stageComplete, qualified:matchesApp.manualAdvanceEligiblePlayers().length,
        eliminated:matchesApp.manualAdvanceEliminatedPlayers().length,
        configuredDestinations:(state.destinations || []).length,
        wildcardSeats:(state.wildcardSlots || []).length });
      return;
    }
    if (message.action !== 'save') return;
    if (!matchesApp.matchEditAllowed) throw new Error('You do not have permission to edit the selected pulje.');
    const chosen = message.savedSelections || {};
    await matchesApp.loadManualAdvancement(poolId);
    if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
    if (!matchesApp.manualAdvanceState) throw new Error('Destination and wildcard data did not load.');
    function restore(target, source) {
      Object.keys(source || {}).forEach(id => {
        if (Object.prototype.hasOwnProperty.call(target,id)) matchesApp.$set(target,id,source[id]);
      });
    }
    restore(matchesApp.manualWildcardAssignments,chosen.wildcards);
    restore(matchesApp.manualWildcardDestinationAssignments,chosen.wildcardDestinations);
    restore(matchesApp.manualAdvanceAssignments,chosen.destinations);
    restore(matchesApp.manualReplacementAssignments,chosen.replacements);
    // Compare with the freshly loaded database state. A replacement-only save must
    // not POST unchanged wildcard routes: that call can reject a valid replacement
    // before the replacement endpoint is ever reached.
    const stateBeforeSave = matchesApp.manualAdvanceState;
    const changedWildcards = matchesApp.manualAdvanceEliminatedPlayers().some(player => {
      const key = String(player.playerId);
      const desired = matchesApp.manualWildcardAssignments[key];
      const existing = (stateBeforeSave.wildcardSlots || []).find(slot =>
        slot.playerId != null && Number(slot.playerId) === Number(player.playerId));
      const existingSeatId = existing ? Number(existing.seatId) : null;
      const selectedSeatId = desired == null || desired === '' ? null : Number(desired);
      if (selectedSeatId !== existingSeatId) return true;
      if (selectedSeatId == null) return false;
      const selectedSlot = (stateBeforeSave.wildcardSlots || []).find(slot =>
        Number(slot.seatId) === selectedSeatId);
      const oldPoolId = Number(selectedSlot &&
        (selectedSlot.preferredDestinationPoolMatchId || selectedSlot.destinationPoolMatchId));
      const newPoolId = Number(matchesApp.manualWildcardDestinationAssignments[String(selectedSeatId)] || oldPoolId);
      return newPoolId !== oldPoolId;
    });
    const changedDestinations = matchesApp.manualAdvanceEligiblePlayers().some(player => {
      const key = String(player.playerId);
      const desired = matchesApp.manualAdvanceAssignments[key];
      const old = (stateBeforeSave.destinations || []).find(destination =>
        destination.configuredForSource && Number(destination.autoSelectPlace) === Number(player.place));
      return desired != null && desired !== '' && (!old || Number(old.seatId) !== Number(desired));
    });
    const requestedReplacements = Object.entries(chosen.replacements || {})
      .map(([eliminated, qualified]) => ({
        eliminated: Number(eliminated),
        qualified: qualified == null || qualified === '' ? null : Number(qualified)
      }));
    const hasReplacementChanges = requestedReplacements.some(item => {
      const old = matchesApp.manualReplacementSaved[String(item.eliminated)];
      return (old == null ? null : Number(old)) !== item.qualified;
    });
    if (matchesApp.manualAdvanceState.stageComplete) {
      if (changedWildcards) {
        await matchesApp.saveManualWildcards();
        if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      }
      restore(matchesApp.manualAdvanceAssignments,chosen.destinations);
      // A replacement changes which player occupies a qualification route.
      // Do not post stale normal qualification assignments in the same save;
      // they can fail as "pool not available for that qualifying place".
      if (changedDestinations && !hasReplacementChanges) {
        await matchesApp.saveManualAdvancement();
        if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      }
      // Qualifier advancement can reassign destination seats after wildcard
      // placement. Re-read the latest wildcard seat IDs and reconcile the
      // selected players/destinations once more in the *same* Save click.
      // Never replay stale seat IDs from before the qualifier save.
      if (changedWildcards && matchesApp.manualAdvanceEliminatedPlayers().length) {
        await matchesApp.loadManualAdvancement(poolId);
        if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
        const state = matchesApp.manualAdvanceState;
        const requested = Object.entries(chosen.wildcards || {})
          .filter(([id, seat]) => seat !== null && seat !== undefined && seat !== '')
          .map(([id, seat]) => ({ playerId: Number(id), seatId: Number(seat),
            poolId: Number((chosen.wildcardDestinations || {})[String(seat)]) }));
        for (const item of requested) {
          // Find the seat that is *currently* reserved for this player.
          // That seat may differ after the first wildcard placement.
          const current = (state.wildcardSlots || []).find(slot => Number(slot.playerId) === item.playerId);
          if (!current) throw new Error('Wildcard player '+item.playerId+' was not retained after saving.');
          matchesApp.$set(matchesApp.manualWildcardAssignments, String(item.playerId), Number(current.seatId));
          if (Number.isInteger(item.poolId) && item.poolId > 0) {
            matchesApp.$set(matchesApp.manualWildcardDestinationAssignments, String(current.seatId), item.poolId);
          }
        }
        if (requested.length) {
          await matchesApp.saveManualWildcards();
          if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
        }
      }
      // A first save may relocate a wildcard to a different reserved seat.
      // Check the freshly persisted state, not the stale dropdown seat IDs,
      // and reconcile any remaining destination changes before confirming.
      const requestedByPlayer = Object.entries(chosen.wildcards || {})
        .filter(([id, seat]) => seat !== null && seat !== undefined && seat !== '')
        .map(([id, seat]) => ({
          playerId: Number(id),
          destinationPoolId: Number((chosen.wildcardDestinations || {})[String(seat)])
        }));
      if (changedWildcards && requestedByPlayer.length) {
        let verified = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          await matchesApp.loadManualAdvancement(poolId);
          if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
          const slots = (matchesApp.manualAdvanceState && matchesApp.manualAdvanceState.wildcardSlots) || [];
          const pending = requestedByPlayer.map(item => {
            const slot = slots.find(x => Number(x.playerId) === item.playerId);
            if (!slot) throw new Error('Wildcard player ' + item.playerId + ' was not saved.');
            const storedPool = Number(slot.preferredDestinationPoolMatchId || slot.destinationPoolMatchId);
            return { ...item, seatId: Number(slot.seatId), storedPool };
          }).filter(item => Number.isInteger(item.destinationPoolId) && item.destinationPoolId > 0 && item.storedPool !== item.destinationPoolId);
          if (!pending.length) { verified = true; break; }
          if (attempt === 2) break;
          for (const item of requestedByPlayer) {
            const slot = slots.find(x => Number(x.playerId) === item.playerId);
            matchesApp.$set(matchesApp.manualWildcardAssignments, String(item.playerId), Number(slot.seatId));
            if (Number.isInteger(item.destinationPoolId) && item.destinationPoolId > 0)
              matchesApp.$set(matchesApp.manualWildcardDestinationAssignments, String(slot.seatId), item.destinationPoolId);
          }
          await matchesApp.saveManualWildcards();
          if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
        }
        if (!verified) throw new Error('Wildcard destination was not persisted. The save was not confirmed; check the chosen pulje.');
      }
    }
    if (matchesApp.manualAdvanceState.stageComplete && hasReplacementChanges) {
      await matchesApp.loadManualAdvancement(poolId);
      if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      const saved = matchesApp.manualReplacementSaved || {};
      const toSave = requestedReplacements.filter(item => {
        const old = saved[String(item.eliminated)];
        return (old == null ? null : Number(old)) !== item.qualified;
      });
      for (const item of toSave) matchesApp.$set(matchesApp.manualReplacementAssignments,
        String(item.eliminated), item.qualified);
      await matchesApp.saveManualReplacements();
      if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      await matchesApp.loadManualAdvancement(poolId);
      if (matchesApp.manualAdvanceError) throw new Error(matchesApp.manualAdvanceError);
      for (const item of requestedReplacements) {
        const actual = matchesApp.manualReplacementSaved[String(item.eliminated)];
        if ((actual == null ? null : Number(actual)) !== item.qualified)
          throw new Error('The replacement for player ' + item.eliminated + ' was not saved.');
      }
    }
    respond({ok:true, savedAdvancement:!!matchesApp.manualAdvanceState.stageComplete});
  } catch(e) { respond(null, e.message || 'Advancement save failed.'); }
});
